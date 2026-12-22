// SPDX-License-Identifier: LicenseRef-MITNC-1.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMappedSession } from '../openui/src/main/ets/generated/OpenUiMappedRuntime.js';

function open(source) {
  const session = createMappedSession();
  let result = JSON.parse(session.replace(source));
  return {
    get result() { return result; },
    click(caption) {
      const label = result.components.find(node => node.text === caption);
      const button = result.components.find(node => node.component === 'Button' && node.child === label.id);
      result = JSON.parse(session.dispatchAction(button.id));
      return result;
    },
    edit(name, value) {
      const binding = result.bindings.find(field => field.name === name);
      result = JSON.parse(session.setField(binding.componentId, JSON.stringify(value)));
      return result;
    },
    invalidFields() {
      return result.bindings.filter(field => result.validationErrors[field.componentId]).map(field => field.name).sort();
    }
  };
}

const forms = `$first = ""
$other = ""
$filter = "all"
root = Stack([first, other, Button("Reset shared field", @Reset($other)), Button("Reset filter", @Reset($filter))])
first = Form("first", Buttons([Button("Submit first", @ToAssistant("first")), Button("Reset first", @Reset($first)), Button("Reset then fail", Action([@Reset($first), @OpenUrl("missing-scheme")]), "secondary")]), [FormControl("First", Input("firstName", null, "text", {required:true}, $first)), FormControl("Local", Input("localNote", null, "text", {required:true}))])
other = Form("other", Buttons([Button("Submit other", @ToAssistant("other"))]), [FormControl("Other", Input("otherName", null, "text", {required:true}, $other))])`;

test('form and standalone resets clear validation only in the relevant forms', () => {
  const app = open(forms);
  app.click('Submit first');
  app.click('Submit other');
  assert.deepEqual(app.invalidFields(), ['firstName', 'localNote', 'otherName']);
  app.click('Reset filter');
  assert.deepEqual(app.invalidFields(), ['firstName', 'localNote', 'otherName']);
  app.click('Reset first');
  assert.deepEqual(app.invalidFields(), ['otherName']);
  app.click('Submit first');
  app.click('Reset shared field');
  assert.deepEqual(app.invalidFields(), ['firstName', 'localNote']);
});

test('failed action restores validation and data after a reset', () => {
  const app = open(forms);
  app.edit('firstName', 'Ann');
  app.click('Submit first');
  app.click('Submit other');
  assert.throws(() => app.click('Reset then fail'), /ACTION_URL/);
  app.click('Reset filter');
  assert.deepEqual(app.invalidFields(), ['localNote', 'otherName']);
  assert.equal(app.result.state.$first, 'Ann');
  assert.equal(app.result.stats.externalActions, 0);
});

test('validation and unchanged external actions reuse the current projection', () => {
  const app = open(forms);
  const evaluations = app.result.stats.evaluations;
  assert.deepEqual(app.click('Submit other').actions, []);
  assert.deepEqual(app.invalidFields(), ['otherName']);
  assert.equal(app.click('Submit other').stats.evaluations, evaluations);
  app.edit('otherName', 'Lin');
  const afterEdit = app.result.stats.evaluations;
  assert.deepEqual(app.click('Submit other').actions[0].context.formState, {other:{otherName:'Lin'}});
  assert.equal(app.result.stats.evaluations, afterEdit);
  const simple = open('root = Stack([Button("Continue", Action([@ToAssistant("First"), @OpenUrl("https://example.com")]))])');
  const initial = simple.result.stats.evaluations;
  assert.deepEqual(simple.click('Continue').actions.map(action => action.name), ['continue_conversation', 'open_url']);
  assert.equal(simple.result.stats.evaluations, initial);
});

test('each external action gets the form values at its position in the plan', () => {
  const app = open(`$name = "old"
root = Stack([Form("guest", Buttons([Button("Update", Action([@Set($name, "Lin"), @ToAssistant("First"), @OpenUrl("https://example.com"), @Set($name, "Ann"), @ToAssistant("Second")]))]), [FormControl("Name", Input("name", null, "text", {required:true}, $name))])])`);
  const before = app.result.stats.evaluations;
  const {actions, stats} = app.click('Update');
  assert.deepEqual(actions.map(action => action.context.formState.guest.name), ['Lin', 'Lin', 'Ann']);
  assert.equal(stats.evaluations - before, 2);
});

test('a set followed by reset keeps intermediate field values out of the projection', () => {
  const app = open(`$day = "2026-10-25"
root = Stack([Form("guest", Buttons([Button("Submit", @ToAssistant("send")), Button("Restore", Action([@Set($day, "pending"), @Reset($day), @ToAssistant("done")]))]), [FormControl("Day", Input("day", null, "date", {required:true}, $day))])])`);
  app.click('Submit');
  app.edit('day', '2026-10-26');
  assert.deepEqual(app.click('Restore').actions[0].context.formState.guest, {day:'2026-10-25'});
});

test('mapped date fields use the native range for defaults and edits', () => {
  const program = day => `$day = "${day}"\nroot = Stack([Input("day", null, "date", null, $day)])`;
  const app = open(program('5000-12-31'));
  app.edit('day', '0001-01-01');
  assert.throws(() => app.edit('day', '5001-01-01'), /FIELD_VALUE/);
  assert.throws(() => open(program('5001-01-01')), /FIELD_VALUE/);
});

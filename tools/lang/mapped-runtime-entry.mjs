// SPDX-License-Identifier: LicenseRef-MITNC-1.0
import { createStreamingParser, createStore, evaluate, evaluateRoot, resolveStateField, tokenize, split, parseExpression } from '@openuidev/lang-core';
import { mappedLibrary, mappedRegistry, mappedSupport } from './mapped-registry.mjs';
import { mappedSystemPrompt } from './mapped-system-prompt.generated.mjs';

const schema = mappedLibrary.toJSONSchema();
const mappings = new Map(mappedRegistry.map(entry => [entry.name, entry]));
const pureBuiltins = new Set(['Each', 'Filter', 'Sort', 'Count']);
const actionCalls = new Set(['Action', 'Set', 'Reset', 'ToAssistant', 'OpenUrl']);
const nativeFields = new Set(['OpenUiForm', 'OpenUiInput', 'OpenUiCheckbox', 'OpenUiToggle', 'OpenUiSelect',
  'OpenUiRadioGroup', 'OpenUiSlider', 'OpenUiDatePicker', 'OpenUiTimePicker']);
const stateful = name => mappings.get(name)?.native?.some(kind => nativeFields.has(kind));
const identifier = value => typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
const booleanRecord = value => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length <= 64 && Object.keys(value).every(key => identifier(key) && typeof value[key] === 'boolean');
function temporalValue(kind, value) {
  if (value === '') return true;
  if (kind === 'time') return /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
  if (kind !== 'date') return true;
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value &&
    value >= '0001-01-01' && value <= '5000-12-31';
}
function stableKey(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) { hash = Math.imul(hash ^ value.charCodeAt(index), 16777619); }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
function canonicalAction(value, depth = 0) {
  if (depth > 64) throw Error('OPENUI_MAPPED_ACTION_CONTEXT_DEPTH');
  if (Array.isArray(value)) return '[' + value.map(item => canonicalAction(item, depth + 1)).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().filter(key => value[key] !== undefined)
    .map(key => JSON.stringify(key) + ':' + canonicalAction(value[key], depth + 1)).join(',') + '}';
  return JSON.stringify(value) ?? 'null';
}
function validateStateDeclarations(source, candidate) {
  const seen = new Set();
  // Reuse upstream tokenization and statement/expression parsing. In lang-core
  // 1.0.1 a derived declaration can materialize as an AST object, not a computed
  // value. This bounded profile only declares scalar defaults; expressions
  // belong directly in component props and conditional child slots.
  for (const statement of split(tokenize(source))) {
    if (!statement.id.startsWith('$')) continue;
    if (seen.has(statement.id)) throw Error('OPENUI_MAPPED_STATE_DUPLICATE:' + statement.id);
    seen.add(statement.id);
    const ast = parseExpression(statement.tokens);
    const value = candidate.stateDeclarations[statement.id];
    const scalar = ['Str', 'Num', 'Bool'].includes(ast.k) && ['string', 'number', 'boolean'].includes(typeof value) &&
      (typeof value !== 'number' || Number.isFinite(value));
    const record = ast.k === 'Obj' && ast.entries.length <= 64 && new Set(ast.entries.map(([key]) => key)).size === ast.entries.length &&
      ast.entries.every(([key, item]) => identifier(key) && item.k === 'Bool') && booleanRecord(value);
    if (!scalar && !record) throw Error('OPENUI_MAPPED_STATE_INITIALIZER:' + statement.id);
  }
}
/** Inspect capabilities and budgets only. All expressions, collection operators
 * and loop-variable substitution still execute in the official evaluator. */
function validateProgramCapabilities(source) {
  const statements = new Map(split(tokenize(source)).map(statement => [statement.id, parseExpression(statement.tokens)]));
  let nodes = 0, repeatedNodes = 0;
  function repeatedDisplay(node, loopName, seen = new Set(), depth = 0) {
    if (!node || typeof node !== 'object') return;
    if (++repeatedNodes > 10000 || depth > 64) throw Error('OPENUI_MAPPED_AST_BUDGET');
    if (node.k === 'Comp') {
      if (node.name === 'Each') throw Error('OPENUI_MAPPED_NESTED_EACH_UNSUPPORTED');
      if (stateful(node.name)) throw Error('OPENUI_MAPPED_REPEATED_FIELD_UNSUPPORTED');
    }
    if (node.k === 'Ref' && node.n !== loopName && statements.has(node.n) && !seen.has(node.n)) {
      const next = new Set(seen); next.add(node.n); repeatedDisplay(statements.get(node.n), loopName, next, depth + 1);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) for (const child of value) {
        if (Array.isArray(child)) for (const entry of child) repeatedDisplay(entry, loopName, seen, depth + 1);
        else repeatedDisplay(child, loopName, seen, depth + 1);
      } else if (value && typeof value === 'object') repeatedDisplay(value, loopName, seen, depth + 1);
    }
  }
  function inspect(node, depth = 0) {
    if (!node || typeof node !== 'object') return;
    if (++nodes > 10000 || depth > 64) throw Error('OPENUI_MAPPED_AST_BUDGET');
    if (node.k === 'Arr' && node.els.length > 200) throw Error('OPENUI_MAPPED_ARRAY_LIMIT');
    if (node.k === 'Comp') {
      if (node.name === 'Query' || node.name === 'Mutation') throw Error('OPENUI_MAPPED_REMOTE_UNSUPPORTED');
      if (!mappings.has(node.name) && !pureBuiltins.has(node.name) && !actionCalls.has(node.name)) throw Error('OPENUI_MAPPED_CALL_UNSUPPORTED:' + node.name);
      const count = node.args.length;
      if ((node.name === 'Each' && count !== 3) || (node.name === 'Filter' && count !== 4) ||
        (node.name === 'Sort' && (count < 2 || count > 3)) || (node.name === 'Count' && count !== 1))
        throw Error('OPENUI_MAPPED_BUILTIN_ARGUMENTS:' + node.name);
      if (node.name === 'Each') {
        const variable = node.args[1];
        const name = variable?.k === 'Ref' ? variable.n : variable?.k === 'Str' ? variable.v : '';
        if (!identifier(name)) throw Error('OPENUI_MAPPED_EACH_VARIABLE');
        repeatedDisplay(node.args[0], name); repeatedDisplay(node.args[2], name);
      }
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) for (const child of value) {
        if (Array.isArray(child)) for (const entry of child) inspect(entry, depth + 1);
        else inspect(child, depth + 1);
      } else if (value && typeof value === 'object') inspect(value, depth + 1);
    }
  }
  for (const node of statements.values()) inspect(node);
}
export function getMappedSystemPrompt() { return mappedSystemPrompt; }
export function getMappedLibrarySchema() { return JSON.stringify(schema); }
export function getMappedSupportManifest() { return JSON.stringify(mappedSupport); }

/** Official parser/store/evaluator with a native component projection. This
 * session performs no I/O and never invokes a model or a host business tool. */
export function createMappedSession() {
  let store = createStore(), parsed = null, disposed = false;
  let currentActions = new Map(), currentFields = new Map(), currentLogicalFields = new Map(), current = null;
  let validatedForms = new Set();
  const stats = { replacements: 0, evaluations: 0, stateUpdates: 0, internalActions: 0, externalActions: 0 };
  const ensure = () => { if (disposed) throw Error('OPENUI_MAPPED_DISPOSED'); };
  const context = () => ({ getState: name => store.get(name), resolveRef: name => { throw Error('OPENUI_MAPPED_UNRESOLVED_REFERENCE:' + name); },
    reportError: message => { throw Error('OPENUI_MAPPED_EVALUATION:' + message); } });
  const stateName = name => typeof name === 'string' && /^\$[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) &&
    !['$__proto__', '$constructor', '$prototype'].includes(name) && Object.prototype.hasOwnProperty.call(parsed.stateDeclarations, name);
  const restore = snapshot => { store.dispose(); store = createStore(); store.initialize(parsed?.stateDeclarations || {}, snapshot); };
  const validateStore = () => {
    const snapshot = store.getSnapshot(), declared = {};
    for (const name of Object.keys(parsed.stateDeclarations)) {
      const value = snapshot[name];
      if (!['string', 'boolean'].includes(typeof value) && !(typeof value === 'number' && Number.isFinite(value)) && !booleanRecord(value))
        throw Error('OPENUI_MAPPED_STATE_VALUE:' + name);
      declared[name] = value;
    }
    if (JSON.stringify(declared).length > 65536) throw Error('OPENUI_MAPPED_STATE_LIMIT');
  };

  function project() {
    stats.evaluations++;
    const errors = [], bindings = [], components = [], ids = new Set(), actions = new Map(), fields = new Map(), logicalFields = new Map(), forms = new Set();
    let arrayVisits = 0;
    const root = evaluateRoot(parsed, { ctx: context(), library: mappedLibrary, store, errors });
    if (errors.length || !root) throw Error('OPENUI_MAPPED_EVALUATION:' + errors.map(item => item.message).join(','));
    const add = node => {
      if (components.length >= 200 || ids.has(node.id)) throw Error('OPENUI_MAPPED_TREE_LIMIT_OR_DUPLICATE');
      ids.add(node.id); components.push(node); return node.id;
    };
    function logicalField(formName, name, metadata) {
      if (!identifier(name)) throw Error('OPENUI_MAPPED_FIELD_NAME');
      const key = JSON.stringify([formName, name]);
      if (logicalFields.has(key)) throw Error('OPENUI_MAPPED_DUPLICATE_FIELD');
      logicalFields.set(key, { ...metadata, name, formName });
    }
    function stateField(name, bindingValue, formName) {
      const key = formName ? formName + ':' + name : name;
      const field = resolveStateField(name, bindingValue, store, context(), () => store.get('field:' + key),
        (_, value) => store.set('field:' + key, value));
      if (field.isReactive && !stateName(bindingValue.target)) throw Error('OPENUI_MAPPED_UNDECLARED_BINDING');
      return field;
    }
    function displayArray(value, depth = 0) {
      if (depth > 32) throw Error('OPENUI_MAPPED_ARRAY_DEPTH');
      if (Array.isArray(value)) { for (const child of value) displayArray(child, depth + 1); return; }
      if (!value || value.type !== 'element') return;
      if (stateful(value.typeName)) throw Error('OPENUI_MAPPED_REPEATED_FIELD_UNSUPPORTED');
      for (const child of Object.values(value.props)) {
        if (Array.isArray(child) || child?.type === 'element') displayArray(child, depth + 1);
      }
    }
    function childrenAt(children, path, formName) {
      if (!Array.isArray(children)) throw Error('OPENUI_MAPPED_CHILDREN');
      const output = [];
      function flatten(values, arrayPath, nesting) {
        if (nesting > 8) throw Error('OPENUI_MAPPED_ARRAY_DEPTH');
        if (values.length > 200) throw Error('OPENUI_MAPPED_ARRAY_LIMIT');
        for (let index = 0; index < values.length; index++) {
          if (++arrayVisits > 1000) throw Error('OPENUI_MAPPED_ARRAY_BUDGET');
          const child = values[index], childPath = arrayPath + '_' + index;
          if (Array.isArray(child)) { displayArray(child); flatten(child, childPath, nesting + 1); }
          else { const id = visit(child, childPath, '', false, formName); if (id) output.push(id); }
        }
      }
      flatten(children, path, 0); return output;
    }
    function visit(element, path, label = '', isRoot = false, formName = '') {
      if (element == null) return undefined;
      if (element.type !== 'element' || path.split('_').length > 24) throw Error('OPENUI_MAPPED_TREE_VALUE');
      const entry = mappings.get(element.typeName);
      if (!entry?.map) throw Error('OPENUI_MAPPED_COMPONENT:' + element.typeName);
      // Paths retain null slots in conditional children. Statement IDs win when
      // upstream retains them; synthetic IDs are always in a separate namespace.
      const id = isRoot ? 'root' : 'n_' + (element.statementId || path).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 68);
      const ctx = {
        label, add, formName,
        children: children => childrenAt(children, path, formName),
        visit: (child, suffix, childLabel = '', childForm = formName) => visit(child, path + '_' + suffix, childLabel, false, childForm),
        registerForm: name => {
          if (!identifier(name) || formName || forms.has(name)) throw Error('OPENUI_MAPPED_FORM_NAME_OR_NESTING');
          forms.add(name);
        },
        action: (componentId, value, caption, options = {}) => {
          const plan = value || { steps: [{ type: 'continue_conversation', message: caption }] };
          if (!Array.isArray(plan.steps) || plan.steps.length < 1 || plan.steps.length > 16 ||
            plan.steps.some(step => !['set', 'reset', 'continue_conversation', 'open_url'].includes(step.type))) throw Error('OPENUI_MAPPED_ACTION_UNSUPPORTED');
          const definition = { plan, formName, validate: (options.variant ?? 'primary') === 'primary' &&
            plan.steps.some(step => step.type === 'continue_conversation') };
          // Positional list slots may now represent a different item. Bind a
          // raw native event to the exact current evaluated plan, not only to
          // that slot's reusable ID. The controller checks this whole context.
          const association = canonicalAction(definition);
          if (association.length > 65536) throw Error('OPENUI_MAPPED_ACTION_CONTEXT_LIMIT');
          actions.set(componentId, definition);
          return { event: { name: 'mapped_action', context: { actionId: componentId, plan: association } } };
        },
        field: (componentId, name, bindingValue, config) => {
          const opts = Array.isArray(config) ? { kind: 'select', options: config } : config;
          if (!opts || !['text', 'select', 'date', 'time'].includes(opts.kind) || (opts.required !== undefined && typeof opts.required !== 'boolean')) throw Error('OPENUI_MAPPED_FIELD_CONFIG');
          const options = opts.options;
          if (opts.kind === 'select' && (!Array.isArray(options) || options.length < 1 || options.length > 100 || new Set(options.map(option => option.value)).size !== options.length ||
            options.some(option => typeof option.value !== 'string' || !option.value.trim() || option.value.length > 500 ||
              typeof option.label !== 'string' || !option.label || option.label.length > 500 ||
              (option.description !== undefined && (typeof option.description !== 'string' || option.description.length > 8192))))) throw Error('OPENUI_MAPPED_OPTIONS');
          const field = stateField(name, bindingValue, formName);
          const value = field.value ?? opts.defaultValue ?? '';
          if (typeof value !== 'string' || value.length > 8192 || !temporalValue(opts.kind, value) || (opts.kind === 'select' && value !== '' && !options.some(option => option.value === value))) throw Error('OPENUI_MAPPED_FIELD_VALUE');
          fields.set(componentId, { field, kind: opts.kind, options });
          logicalField(formName, name, { kind: opts.kind, value, required: opts.required === true, componentId });
          bindings.push({ componentId, name, target: field.isReactive ? bindingValue.target : '', value, ...(formName ? { formName } : {}) });
          return value;
        },
        checkboxGroup: (componentId, name, bindingValue, items, options = {}) => {
          if (!Array.isArray(items) || items.length < 1 || items.length > 64 || (options.required !== undefined && typeof options.required !== 'boolean')) throw Error('OPENUI_MAPPED_GROUP_ITEMS');
          items = items.map(item => item?.typeName === 'CheckBoxItem' ? item.props : item);
          const names = new Set();
          for (const item of items) {
            if (!item || !identifier(item.name) || names.has(item.name) ||
              typeof item.label !== 'string' || !item.label || item.label.length > 500 ||
              typeof item.description !== 'string' || item.description.length > 8192 ||
              (item.defaultChecked !== undefined && typeof item.defaultChecked !== 'boolean')) throw Error('OPENUI_MAPPED_GROUP_ITEM');
            names.add(item.name);
          }
          const field = stateField(name, bindingValue, formName);
          if (field.value !== undefined && !booleanRecord(field.value)) throw Error('OPENUI_MAPPED_GROUP_VALUE');
          const values = {};
          const leaves = items.map(item => {
            const p = item, id = componentId.slice(0, 56) + '_item_' + stableKey(p.name);
            const value = field.value?.[p.name] ?? p.defaultChecked ?? false;
            values[p.name] = value;
            fields.set(id, { field, kind: 'boolean', itemName: p.name, items });
            bindings.push({ componentId: id, name, itemName: p.name, target: field.isReactive ? bindingValue.target : '', value,
              ...(formName ? { formName } : {}) });
            return { id, field: '_group_' + stableKey(componentId + '|' + p.name), label: p.label, description: p.description, value };
          });
          logicalField(formName, name, { kind: 'group', value: values, required: options.required === true, componentId: leaves[0].id });
          return { values, items: leaves };
        }
      };
      return add(entry.map(id, element.props, ctx));
    }
    visit(root, 'root', '', true);
    // Composition can add a native container (Card -> Card + Column), so the
    // native depth budget must be checked after projection, not just on DSL paths.
    const lookup = new Map(components.map(component => [component.id, component]));
    function depth(id, edges) {
      if (edges > 25) throw Error('OPENUI_MAPPED_NATIVE_DEPTH');
      const node = lookup.get(id); if (!node) throw Error('OPENUI_MAPPED_NATIVE_REFERENCE');
      for (const child of node.children || (node.child ? [node.child] : [])) depth(child, edges + 1);
    }
    depth('root', 0);
    // Root first is a convenient deterministic IR convention, not a renderer requirement.
    components.sort((a, b) => a.id === 'root' ? -1 : b.id === 'root' ? 1 : 0);
    currentActions = actions; currentFields = fields; currentLogicalFields = logicalFields;
    current = { components, bindings, state: store.getSnapshot(), validationErrors: validationErrors(), errors: [], incomplete: false, unresolved: [], complete: true };
    return current;
  }
  function validationErrors() {
    const errors = {};
    for (const field of currentLogicalFields.values()) {
      if (!validatedForms.has(field.formName) || !field.required) continue;
      if (field.kind === 'group' ? !Object.values(field.value).some(Boolean) : !field.value.trim())
        errors[field.componentId] = field.kind === 'group' ? 'group_required' : 'required';
    }
    return errors;
  }
  function formPayload(name) {
    const fields = {};
    for (const field of currentLogicalFields.values()) if (field.formName === name) fields[field.name] = field.value;
    return { formName: name, formState: { [name]: fields } };
  }
  function result(actions = []) { return JSON.stringify({ ...current, actions, stats: { ...stats } }); }
  return {
    replace(source) {
      ensure();
      if (typeof source !== 'string' || source.length > 262144) throw Error('OPENUI_MAPPED_SOURCE_LIMIT');
      // Materializing referenced component declarations can amplify a small
      // program. Check reference/array budgets before asking the streaming
      // parser to materialize the completed document.
      try { validateProgramCapabilities(source); }
      catch (error) {
        if (String(error.message).startsWith('OPENUI_MAPPED_')) throw error;
        throw Error('OPENUI_MAPPED_PARSE:' + error.message);
      }
      const candidate = createStreamingParser(schema, 'Stack').push(source, true);
      const errors = candidate.meta.errors.filter(error => error.severity !== 'warning');
      if (candidate.queryStatements.length || candidate.mutationStatements.length) throw Error('OPENUI_MAPPED_REMOTE_UNSUPPORTED');
      if (errors.length || candidate.meta.incomplete || candidate.meta.unresolved.length || (!candidate.root && !candidate.rootExpression))
        throw Error('OPENUI_MAPPED_PARSE:' + (errors.map(error => error.code).join(',') || 'incomplete'));
      validateStateDeclarations(source, candidate);
      if (Object.keys(candidate.stateDeclarations).length > 64 || JSON.stringify(candidate.stateDeclarations).length > 65536) throw Error('OPENUI_MAPPED_STATE_LIMIT');
      const previous = { parsed, store, currentActions, currentFields, currentLogicalFields, current, validatedForms };
      parsed = candidate; store = createStore(); store.initialize(parsed.stateDeclarations, {}); validatedForms = new Set();
      try { project(); stats.replacements++; previous.store.dispose(); return result(); }
      catch (error) { store.dispose(); ({ parsed, store, currentActions, currentFields, currentLogicalFields, current, validatedForms } = previous); throw error; }
    },
    setField(componentId, valueJson) {
      ensure(); if (!parsed) throw Error('OPENUI_MAPPED_NO_PROGRAM');
      const binding = currentFields.get(componentId); const value = JSON.parse(valueJson);
      if (!binding || (binding.kind === 'boolean' ? typeof value !== 'boolean' : typeof value !== 'string' || value.length > 8192 || !temporalValue(binding.kind, value) ||
        (binding.kind === 'select' && !binding.options.some(option => option.value === value)))) throw Error('OPENUI_MAPPED_FIELD_VALUE');
      const before = store.getSnapshot();
      try {
        if (binding.kind === 'boolean') {
          const aggregate = {};
          for (const item of binding.items) aggregate[item.name] = binding.field.value?.[item.name] ?? item.defaultChecked ?? false;
          binding.field.setValue({ ...aggregate, [binding.itemName]: value });
        } else binding.field.setValue(value);
        project(); stats.stateUpdates++; return result();
      }
      catch (error) { restore(before); project(); throw error; }
    },
    dispatchAction(componentId) {
      ensure(); if (!parsed) throw Error('OPENUI_MAPPED_NO_PROGRAM');
      const action = currentActions.get(componentId); if (!action) throw Error('OPENUI_MAPPED_ACTION_UNKNOWN');
      const { plan, formName } = action;
      const previousValidation = new Set(validatedForms);
      if (action.validate && formName) {
        if (!validatedForms.has(formName)) {
          validatedForms.add(formName);
          current.validationErrors = validationErrors();
        }
        for (const field of currentLogicalFields.values()) {
          if (field.formName === formName && current.validationErrors[field.componentId]) return result();
        }
      }
      const before = store.getSnapshot(), outgoing = [];
      let projectionDirty = false;
      function projectChanges() {
        if (projectionDirty) {
          project();
          projectionDirty = false;
        }
      }
      function writeState(target, value, options) {
        if (!Object.is(store.get(target), value)) projectionDirty = true;
        store.set(target, value, options);
      }
      try {
        for (const step of plan.steps) {
          if (step.type === 'set') {
            if (!stateName(step.target) || !step.valueAST) throw Error('OPENUI_MAPPED_SET_TARGET');
            writeState(step.target, evaluate(step.valueAST, context()));
            validateStore();
          } else if (step.type === 'reset') {
            for (const target of step.targets) {
              if (!stateName(target)) throw Error('OPENUI_MAPPED_RESET_TARGET');
              writeState(target, parsed.stateDeclarations[target] ?? null, { pristine: true });
            }
            validateStore();
            if (validatedForms.size) {
              // Scope feedback to the source form and the rendered fields bound to the targets.
              validatedForms.delete(formName);
              for (const binding of current.bindings) {
                if (step.targets.includes(binding.target)) validatedForms.delete(binding.formName);
              }
              current.validationErrors = validationErrors();
            }
          } else if (step.type === 'continue_conversation') {
            if (typeof step.message !== 'string') throw Error('OPENUI_MAPPED_ACTION_MESSAGE');
            projectChanges();
            outgoing.push({ name: 'continue_conversation', context: { message: step.message, ...(step.context === undefined ? {} : { context: step.context }),
              ...(formName ? formPayload(formName) : {}) } });
          } else if (step.type === 'open_url') {
            if (typeof step.url !== 'string' || !/^https:\/\//.test(step.url)) throw Error('OPENUI_MAPPED_ACTION_URL');
            projectChanges(); outgoing.push({ name: 'open_url', context: { url: step.url, ...(formName ? formPayload(formName) : {}) } });
          }
        }
        projectChanges();
        stats.internalActions += plan.steps.filter(step => ['set', 'reset'].includes(step.type)).length;
        stats.externalActions += outgoing.length;
        return result(outgoing);
      } catch (error) { validatedForms = previousValidation; restore(before); project(); throw error; }
    },
    stateSnapshotJson() { ensure(); return JSON.stringify(store.getSnapshot()); },
    currentResult() { ensure(); if (!parsed) throw Error('OPENUI_MAPPED_NO_PROGRAM'); return result(); },
    getStats() { return JSON.stringify(stats); },
    dispose() { if (!disposed) { disposed = true; store.dispose(); currentActions.clear(); currentFields.clear(); currentLogicalFields.clear(); validatedForms.clear(); parsed = null; current = null; } }
  };
}

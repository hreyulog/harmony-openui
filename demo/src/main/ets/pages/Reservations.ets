// SPDX-License-Identifier: LicenseRef-MITNC-1.0
import router from '@ohos.router';
import { OpenUiMappedRuntime, OpenUiActionReceipt, OpenUiComponent, OpenUiView,
  OpenUiThemes, OpenUiTheme } from '@hreyulog/harmony-openui';

const PROGRAM: string = '$slot = ""\n$guest = ""\n' +
  'root = Stack([Card([visit]), Card([contact])], "column", "m")\n' +
  'visit = Form("visit", Buttons([Button("确认时段", @ToAssistant("提交时段")), ' +
  'Button("重置时段", @Reset($slot), "tertiary")]), [FormControl("参观时段", ' +
  'Select("slot", [SelectItem("am", "上午"), SelectItem("pm", "下午")], "请选择时段", {required:true}, $slot))])\n' +
  'contact = Form("contact", Buttons([Button("确认称呼", @ToAssistant("提交称呼")), ' +
  'Button("重置称呼", @Reset($guest), "tertiary")]), [FormControl("访客称呼", ' +
  'Input("guest", "请输入称呼", "text", {required:true}, $guest))])';

@Entry
@Component
struct Reservations {
  private theme: OpenUiTheme = OpenUiThemes.create('light');
  @State locked: boolean = false;
  @State receipt: string = '';
  private observer: number = 0;
  private lastSlot: string = '';
  private runtime: OpenUiMappedRuntime = new OpenUiMappedRuntime('booking', {
    validationMessage: (_code: string, field: OpenUiComponent): string =>
      field.field === 'slot' ? '请选择参观时段' : '请填写访客称呼',
    onAction: (event: OpenUiActionReceipt): void => {
      const form = event.context['formName'] as string;
      const values = (event.context['formState'] as Record<string, Object>)[form] as Record<string, Object>;
      if (form === 'visit') {
        const slot = values['slot'] as string;
        this.receipt = '已确认时段：' + (slot === 'am' ? '上午' : slot === 'pm' ? '下午' : '未选择');
      } else {
        this.receipt = '已确认称呼：' + (values['guest'] as string);
      }
    },
    onError: (message: string): void => { this.receipt = message; }
  });

  aboutToAppear(): void {
    this.runtime.replace(PROGRAM);
    // A host can lock a surface synchronously as soon as the user picks a time.
    this.observer = this.runtime.controller.subscribe((): void => {
      const slot = this.runtime.controller.getFormValues('booking', 'visit')['slot'] as string;
      if (slot === this.lastSlot) { return; }
      this.lastSlot = slot;
      if (slot) {
        this.locked = true;
        this.runtime.controller.setReadOnly('booking', true);
      }
    });
  }

  aboutToDisappear(): void {
    this.runtime.controller.unsubscribe(this.observer);
    this.runtime.dispose();
  }

  build() {
    Column({ space: 14 }) {
      Row({ space: 12 }) {
        Button('返回').fontSize(13).backgroundColor(this.theme.palette.accentContainer)
          .fontColor(this.theme.palette.accent).onClick((): void => { router.back(); })
        Text('分组预约').fontSize(21).fontWeight(FontWeight.Medium).fontColor(this.theme.palette.text)
      }.width('100%')
      Text('两个表单可分别提交和重置。仅供本地体验，不会预约。')
        .fontSize(14).lineHeight(21).width('100%').fontColor(this.theme.palette.secondary)
      if (this.locked) {
        Row({ space: 10 }) {
          Text('已锁定，请核对时段').layoutWeight(1).fontSize(15).fontColor(this.theme.palette.text)
          Button('继续编辑').id('booking-unlock').fontSize(14).backgroundColor(this.theme.palette.accent)
            .onClick((): void => {
              this.locked = false;
              this.runtime.controller.setReadOnly('booking', false);
            })
        }.width('100%')
      } else if (this.receipt) {
        Text(this.receipt).id('booking-receipt').width('100%').fontSize(16).fontColor(this.theme.palette.accent)
      }
      Scroll() {
        OpenUiView({ controller: this.runtime.controller, surfaceId: 'booking', theme: this.theme })
      }.width('100%').layoutWeight(1).align(Alignment.Top)
    }.width('100%').height('100%').padding(18).backgroundColor(this.theme.palette.canvas)
  }
}

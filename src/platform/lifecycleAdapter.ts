import { bindWeChatLifecycle } from './wechatAdapter';

export interface LifecycleHandlers {
  onSuspend: () => void;
  onResume: () => void;
}

export class LifecycleAdapter {
  private readonly handlers: LifecycleHandlers;
  private readonly onVisChange: () => void;
  private readonly onBlur: () => void;

  constructor(handlers: LifecycleHandlers) {
    this.handlers = handlers;

    this.onVisChange = () => {
      if (document.hidden) {
        this.handlers.onSuspend();
      } else {
        this.handlers.onResume();
      }
    };

    this.onBlur = () => {
      this.handlers.onSuspend();
    };

    document.addEventListener('visibilitychange', this.onVisChange);
    window.addEventListener('blur', this.onBlur);
    bindWeChatLifecycle({
      onHide: () => this.handlers.onSuspend(),
      onShow: () => this.handlers.onResume(),
    });
  }

  public destroy(): void {
    document.removeEventListener('visibilitychange', this.onVisChange);
    window.removeEventListener('blur', this.onBlur);
  }
}

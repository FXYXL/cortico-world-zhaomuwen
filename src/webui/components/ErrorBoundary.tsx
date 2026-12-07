/**
 * 局部模块错误边界：单个功能模块渲染异常时不会拖垮整个工作台。
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  moduleName: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[朝暮温 WebUI] 模块「${this.props.moduleName}」渲染失败`, error, info);
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.moduleName !== this.props.moduleName && this.state.error) {
      this.setState({ error: null });
    }
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="cw-card cw-stack-sm">
          <div className="cw-banner is-error">
            <span>模块「{this.props.moduleName}」出现异常：{this.state.error.message}</span>
          </div>
          <div>
            <button
              type="button"
              className="cw-btn is-sm"
              onClick={() => this.setState({ error: null })}
            >
              重新加载该模块
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

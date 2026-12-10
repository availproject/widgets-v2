import { Component, type ReactNode } from "react";

interface BoundaryProps {
  children: ReactNode;
  onReturn(): void;
  onError?(): void;
}

export class WidgetErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="nx-panel">
        <div role="alert" className="nx-feedback">
          <h2>The widget could not display this deposit</h2>
          <p>Check your wallet activity and deposit history before starting another deposit.</p>
        </div>
        <button
          className="nx-primary"
          type="button"
          onClick={() => {
            this.setState({ failed: false });
            this.props.onReturn();
          }}
        >
          Return to deposit options
        </button>
      </section>
    );
  }
}

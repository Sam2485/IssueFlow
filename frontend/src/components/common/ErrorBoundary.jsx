import { Component } from 'react';
import { AlertCircle } from 'lucide-react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-page">
          <AlertCircle size={36} className="text-danger" aria-hidden="true" />
          <h1>Something went wrong</h1>
          <p className="text-secondary">
            An unexpected display error occurred. You can retry or reload the application.
          </p>
          <div className="flex gap-3">
            <button type="button" className="btn btn--secondary" onClick={this.handleReset}>
              Try Again
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => window.location.reload()}
            >
              Reload Application
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

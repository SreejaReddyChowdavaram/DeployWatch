import { Component, Suspense } from 'react';
import { TriangleAlert } from 'lucide-react';
import EmptyState from './EmptyState';

/**
 * Wraps a page that loads on demand. If its code cannot be downloaded (a dropped connection, or
 * a new version was deployed while this tab was open) or it crashes, the user gets a message
 * and a way out instead of a blank screen.
 */
export default class PageBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return <Suspense fallback={this.props.fallback}>{this.props.children}</Suspense>;
    }
    return (
      <div role="alert" className="mx-auto w-full max-w-xl p-6">
        <EmptyState
          icon={TriangleAlert}
          title="This page could not be loaded."
          description="The connection may have dropped, or DeployWatch was just updated. Reloading usually fixes it."
          action={
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
            >
              Reload page
            </button>
          }
        />
      </div>
    );
  }
}

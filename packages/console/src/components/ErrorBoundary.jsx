/**
 * @fileoverview React error boundary for PixoSpritz Console.
 * Catches fatal engine or UI errors and presents a recovery screen instead of a blank page.
 */

import React from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';

/**
 * ErrorBoundary — catches fatal engine errors and displays a
 * user-friendly recovery screen instead of a blank white screen.
 *
 * - Shows the error message in a readable format
 * - Offers "Return to Menu" (dismiss without reloading) and
 *   "Reboot System" (full page reload) options
 * - Does NOT auto-reload, preventing infinite reload loops when a
 *   package manifest is persistently invalid
 */
class ErrorBoundary extends React.Component {
  /**
   * Creates a new ErrorBoundary instance.
   * @param {Object} props - Props.
   */
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  /**
   * Derives updated error boundary state from a thrown error.
   * @param {Error} error - Error.
   * @returns {{ hasError: boolean, error: any }}
   */
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  /**
   * Handles uncaught errors thrown by descendant components.
   * @param {Error} error - Error.
   * @param {Object} errorInfo - Error info.
   */
  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReturnToMenu = () => {
    try {
      this.props.onReset?.();
    } catch {
      // Best-effort host reset before clearing boundary state
    }
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleReboot = () => {
    window.location.reload();
  };

  /**
   * Renders the ErrorBoundary component.
   * @returns {JSX.Element}
   */
  render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error ? this.state.error.toString() : 'Unknown error';
      const isValidationError = errorMsg.includes('PackageValidationError');

      return (
        <div className="error-overlay">
          <div className="error-box">
            <h2>Critical System Failure</h2>
            <p>
              The engine encountered a fatal error and could not continue.
              {isValidationError && (
                <span className="error-hint">
                  ( The package manifest is invalid — check the details below )
                </span>
              )}
            </p>
            <details>
              <summary>Technical Details</summary>
              <pre>{errorMsg}</pre>
              {this.state.errorInfo && <pre>{this.state.errorInfo.componentStack}</pre>}
            </details>
            <div className="error-actions">
              {!this.props.isChromeless && (
                <Button
                  variant="secondary"
                  className="error-btn error-btn--menu"
                  onClick={this.handleReturnToMenu}
                >
                  Return to Menu
                </Button>
              )}
              <Button
                variant="primary"
                className="error-btn error-btn--reboot"
                onClick={this.handleReboot}
              >
                Reboot System
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node,
  onReset: PropTypes.func,
  isChromeless: PropTypes.bool,
};

export default ErrorBoundary;

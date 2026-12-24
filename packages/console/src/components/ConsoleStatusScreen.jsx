import { Button } from '@pixospritz/ui';
import { PHASE } from '../hooks/useCartridgeLoader.js';

/**
 * Renders the Console loading progress splash screen while fetching/validating a cartridge.
 * @param {{ phase: string, progress: number|null }} props
 * @returns {JSX.Element}
 */
export function ConsoleLoadingScreen({ phase, progress }) {
  const isIndeterminate = progress === null;
  return (
    <div className="loading-screen">
      <div className="loading-logo">
        <span className="logo-pixos">Pixo</span>
        <span className="logo-spritz">Spritz</span>
      </div>
      <div className="loading-bar">
        <div
          className={`loading-progress${isIndeterminate ? ' is-indeterminate' : ''}`}
          style={isIndeterminate ? undefined : { width: `${progress}%` }}
        />
      </div>
      <div className="loading-text">
        {phase === PHASE.FETCHING &&
          (progress !== null ? `FETCHING CARTRIDGE... ${progress}%` : 'FETCHING CARTRIDGE...')}
        {phase === PHASE.VALIDATING && 'VALIDATING GAME PACKAGE...'}
        {phase === PHASE.IDLE && 'INITIALIZING CONSOLE...'}
      </div>
    </div>
  );
}

/**
 * Renders the Console fatal cartridge-load error panel with retry and library return actions.
 * @param {{
 *   problem: { code?: string, message?: string, issues?: Array<any> },
 *   isChromeless: boolean,
 *   onRetry: () => void,
 *   onReturnToLauncher: () => void,
 * }} props
 * @returns {JSX.Element}
 */
export function ConsoleErrorScreen({ problem, isChromeless, onRetry, onReturnToLauncher }) {
  return (
    <main className="launcher-shell">
      <div className="loading-logo">
        <span className="logo-pixos">Pixo</span>
        <span className="logo-spritz">Spritz</span>
      </div>
      <div className="error-panel" role="alert">
        <div className="error-code">{problem.code}</div>
        <div className="error-message">{problem.message}</div>
        {problem.issues && (
          <ul className="error-issues">
            {problem.issues
              .filter(issue => issue.severity === 'error')
              .slice(0, 12)
              .map((issue, index) => (
                <li key={`${issue.code}-${index}`}>
                  <code>{issue.code}</code> {issue.path}: {issue.message}
                </li>
              ))}
          </ul>
        )}
        <div className="error-actions">
          <Button variant="primary" className="launcher-button" onClick={onRetry}>
            Retry
          </Button>
          {!isChromeless && (
            <Button
              variant="secondary"
              className="launcher-button secondary"
              onClick={onReturnToLauncher}
            >
              Back to game library
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}

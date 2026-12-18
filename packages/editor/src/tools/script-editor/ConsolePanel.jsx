/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – Console Panel
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Interactive console panel for script output, debugging, and
 * command execution. Integrates with the Script Editor for
 * real-time feedback during script development.
 */

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Check,
  ChevronRight,
  Info,
  Pause,
  Play,
  Search,
  Square,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button, IconButton, Input, SelectPicker } from '@pixospritz/ui';
import './console-panel.css';

/**
 * Console message types for styling
 */
export const ConsoleMessageType = {
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
  SUCCESS: 'success',
  DEBUG: 'debug',
  OUTPUT: 'output',
  COMMAND: 'command',
};

/**
 * ConsolePanel component provides a terminal-like interface for
 * viewing script output, logs, and executing commands.
 *
 * @param {object} props
 * @param {{ messages?: Array<any>, onCommand: Function, isRunning?: boolean, onClear: Function, [key: string]: any }} props.messages - Array of console messages to display
 * @param {function(string):void} props.onCommand - Callback when user executes a command
 * @param {boolean} props.isRunning - Whether a script is currently executing
 * @param {function():void} props.onClear - Callback to clear console
 * @param {function():void} props.onStop - Callback to stop script execution
 * @returns {JSX.Element}
 */
export default function ConsolePanel({
  messages = [],
  onCommand,
  isRunning = false,
  onClear,
  onStop,
  readOnly = false,
}) {
  const [inputValue, setInputValue] = useState('');
  const [commandHistory, setCommandHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [filter, setFilter] = useState('all');
  const [autoScroll, setAutoScroll] = useState(true);

  const consoleRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (autoScroll && consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [messages, autoScroll]);

  // Handle scroll to detect user scrolling up
  const handleScroll = useCallback(() => {
    if (!consoleRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = consoleRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
    setAutoScroll(isAtBottom);
  }, []);

  /**
   * Execute entered command
   */
  const executeCommand = useCallback(() => {
    const command = inputValue.trim();
    if (!command) return;

    // Add to history
    setCommandHistory(prev => [...prev, command]);
    setHistoryIndex(-1);
    setInputValue('');

    // Execute callback
    if (onCommand) {
      onCommand(command);
    }
  }, [inputValue, onCommand]);

  /**
   * Handle keyboard navigation in input
   */
  const handleKeyDown = useCallback(
    e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        executeCommand();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (commandHistory.length > 0) {
          const newIndex =
            historyIndex === -1 ? commandHistory.length - 1 : Math.max(0, historyIndex - 1);
          setHistoryIndex(newIndex);
          setInputValue(commandHistory[newIndex] || '');
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (historyIndex >= 0) {
          const newIndex = historyIndex + 1;
          if (newIndex >= commandHistory.length) {
            setHistoryIndex(-1);
            setInputValue('');
          } else {
            setHistoryIndex(newIndex);
            setInputValue(commandHistory[newIndex] || '');
          }
        }
      } else if (e.key === 'l' && e.ctrlKey) {
        e.preventDefault();
        if (onClear) onClear();
      }
    },
    [executeCommand, commandHistory, historyIndex, onClear]
  );

  /**
   * Filter messages based on selected type
   */
  const filteredMessages = messages.filter(msg => {
    if (filter === 'all') return true;
    if (filter === 'errors') return msg.type === ConsoleMessageType.ERROR;
    if (filter === 'warnings') return msg.type === ConsoleMessageType.WARN;
    if (filter === 'debug') return msg.type === ConsoleMessageType.DEBUG;
    return true;
  });

  /**
   * Format timestamp for display
   */
  const formatTime = timestamp => {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
    });
  };

  /**
   * Get icon for message type
   */
  const getIcon = type => {
    switch (type) {
      case ConsoleMessageType.ERROR:
        return <XCircle size={12} aria-hidden="true" />;
      case ConsoleMessageType.WARN:
        return <AlertTriangle size={12} aria-hidden="true" />;
      case ConsoleMessageType.SUCCESS:
        return <Check size={12} aria-hidden="true" />;
      case ConsoleMessageType.DEBUG:
        return <Search size={12} aria-hidden="true" />;
      case ConsoleMessageType.COMMAND:
        return <ChevronRight size={12} aria-hidden="true" />;
      case ConsoleMessageType.OUTPUT:
        return <ArrowLeft size={12} aria-hidden="true" />;
      default:
        return <Info size={12} aria-hidden="true" />;
    }
  };

  return (
    <div className="console-panel">
      {/* Toolbar */}
      <div className="console-toolbar">
        <div className="console-toolbar-left">
          <span className="console-title">{readOnly ? 'Console output' : 'Console'}</span>
          {isRunning && (
            <span className="console-running">
              <span className="spinner" /> Running...
            </span>
          )}
        </div>

        <div className="console-toolbar-center">
          <SelectPicker
            data={[
              { value: 'all', label: 'All Messages' },
              { value: 'errors', label: 'Errors Only' },
              { value: 'warnings', label: 'Warnings Only' },
              { value: 'debug', label: 'Debug Only' },
            ]}
            value={filter}
            onChange={v => setFilter(v)}
            cleanable={false}
            className="console-filter"
          />
        </div>

        <div className="console-toolbar-right">
          <IconButton
            icon={
              autoScroll ? (
                <ArrowDown size={13} aria-hidden="true" />
              ) : (
                <Pause size={13} aria-hidden="true" />
              )
            }
            className="console-btn"
            active={autoScroll}
            onClick={() => setAutoScroll(!autoScroll)}
            title={autoScroll ? 'Disable auto-scroll' : 'Enable auto-scroll'}
          />
          {isRunning && onStop && (
            <IconButton
              icon={<Square size={12} aria-hidden="true" />}
              className="console-btn console-btn-stop"
              onClick={onStop}
              title="Stop execution"
            />
          )}
          {onClear && (
            <IconButton
              icon={<Trash2 size={13} aria-hidden="true" />}
              className="console-btn"
              onClick={onClear}
              title="Clear console (Ctrl+L)"
            />
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={consoleRef} className="console-messages" onScroll={handleScroll}>
        {filteredMessages.length === 0 ? (
          <div className="console-empty">
            <span className="console-empty-icon" aria-hidden="true">
              <Terminal size={22} />
            </span>
            <span>No console output yet.</span>
            <span className="console-hint">
              {readOnly
                ? 'Run a script to see output here.'
                : 'Run a script or enter a command below.'}
            </span>
          </div>
        ) : (
          filteredMessages.map((msg, idx) => (
            <div key={msg.id || idx} className={`console-message console-${msg.type || 'info'}`}>
              <span className="console-icon">{getIcon(msg.type)}</span>
              <span className="console-time">{formatTime(msg.timestamp)}</span>
              <span className="console-text">
                {msg.source && <span className="console-source">[{msg.source}]</span>}
                {msg.text}
              </span>
              {msg.line && <span className="console-line">Line {msg.line}</span>}
            </div>
          ))
        )}
      </div>

      {!readOnly && (
        <div className="console-input-container">
          <span className="console-prompt">{'>'}</span>
          <Input
            ref={inputRef}
            className="console-input"
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Enter command or Lua expression..."
            disabled={isRunning}
          />
          <Button
            appearance="primary"
            size="sm"
            className="console-run-btn"
            onClick={executeCommand}
            disabled={isRunning || !inputValue.trim()}
            title="Execute (Enter)"
            aria-label="Execute command"
          >
            <Play size={12} aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Hook for managing console state
 * @returns {*}
 */
export function useConsole() {
  const [messages, setMessages] = useState([]);
  const [isRunning, setIsRunning] = useState(false);
  const messageIdRef = useRef(0);

  const log = useCallback((text, type = ConsoleMessageType.INFO, options = {}) => {
    const message = {
      id: ++messageIdRef.current,
      text: String(text),
      type,
      timestamp: Date.now(),
      ...options,
    };
    setMessages(prev => [...prev, message]);
    return message.id;
  }, []);

  const info = useCallback((text, options) => log(text, ConsoleMessageType.INFO, options), [log]);
  const warn = useCallback((text, options) => log(text, ConsoleMessageType.WARN, options), [log]);
  const error = useCallback((text, options) => log(text, ConsoleMessageType.ERROR, options), [log]);
  const success = useCallback(
    (text, options) => log(text, ConsoleMessageType.SUCCESS, options),
    [log]
  );
  const debug = useCallback((text, options) => log(text, ConsoleMessageType.DEBUG, options), [log]);

  const output = useCallback(
    (text, options) => {
      return log(text, ConsoleMessageType.OUTPUT, options);
    },
    [log]
  );

  const command = useCallback(
    text => {
      return log(text, ConsoleMessageType.COMMAND, {});
    },
    [log]
  );

  const clear = useCallback(() => {
    setMessages([]);
  }, []);

  const startExecution = useCallback(() => {
    setIsRunning(true);
  }, []);

  const stopExecution = useCallback(() => {
    setIsRunning(false);
  }, []);

  return useMemo(
    () => ({
      messages,
      isRunning,
      log,
      info,
      warn,
      error,
      success,
      debug,
      output,
      command,
      clear,
      startExecution,
      stopExecution,
    }),
    [
      messages,
      isRunning,
      log,
      info,
      warn,
      error,
      success,
      debug,
      output,
      command,
      clear,
      startExecution,
      stopExecution,
    ]
  );
}

ConsolePanel.propTypes = {
  messages: PropTypes.arrayOf(PropTypes.object),
  onCommand: PropTypes.func,
  isRunning: PropTypes.bool,
  onClear: PropTypes.func,
  onStop: PropTypes.func,
  readOnly: PropTypes.bool,
};

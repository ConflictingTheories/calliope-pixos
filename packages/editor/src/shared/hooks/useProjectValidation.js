/*
 * ---------------------------------------------------------------
 *     PixoSpritz – Editor – Project Validation Hook
 * ---------------------------------------------------------------
 * Runs the unified preflight validator (`runPreflightValidation`)
 * against the active package whenever the archive, manifest, dirty
 * paths, or saved files change, feeding one authoritative report
 * to the status bar, Problems dock, Asset Inspector, and Export gate.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { runPreflightValidation } from '../../core/validation/preflightValidator.js';

/**
 * React hook that manages project validation.
 * @param {{ zip: JSZip, manifestData: any, dirtyPaths: Array }} options - Options object.
 * @returns {{ validationReport: any, validatePackage: any }}
 */
export function useProjectValidation({ zip, manifestData, dirtyPaths }) {
  const [validationReport, setValidationReport] = useState(null);
  const runIdRef = useRef(0);

  const validatePackage = useCallback(async () => {
    const runId = ++runIdRef.current;
    if (!zip) {
      setValidationReport(null);
      return null;
    }
    const errors = [];
    const warnings = [];
    const issues = [];
    let stats = { fileCount: 0, totalBytes: 0, oversizedTextures: 0 };
    try {
      const report = await runPreflightValidation(zip);
      if (report?.stats) stats = report.stats;
      for (const issue of report?.issues || []) {
        const path = issue.filePath || issue.path || 'package';
        const severity = issue.severity === 'error' ? 'error' : 'warning';
        const msg = `${path}: ${issue.message}`;
        issues.push({
          severity,
          code: issue.code || 'preflight',
          path,
          filePath: path,
          message: issue.message,
        });
        if (severity === 'error') errors.push(msg);
        else warnings.push(msg);
      }
    } catch (err) {
      warnings.push(`Validation check skipped: ${err.message}`);
      issues.push({
        severity: 'warning',
        code: 'validator',
        path: 'package',
        filePath: 'package',
        message: `Validation check skipped: ${err.message}`,
      });
    }
    const next = {
      valid: errors.length === 0,
      errors,
      warnings,
      errorCount: errors.length,
      warningCount: warnings.length,
      issues,
      stats,
    };
    if (runId === runIdRef.current) {
      setValidationReport(next);
    }
    return next;
  }, [zip]);

  useEffect(() => {
    if (!zip) {
      runIdRef.current += 1;
      setValidationReport(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      void validatePackage();
    }, 250);
    return () => clearTimeout(timer);
  }, [zip, manifestData, validatePackage, dirtyPaths]);

  // Re-run unified validation after any file is persisted to the package (debounced).
  useEffect(() => {
    if (!zip || typeof document === 'undefined') return undefined;
    let timer = null;
    const onFileSaved = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void validatePackage();
      }, 250);
    };
    document.addEventListener('px:package-file-saved', onFileSaved);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('px:package-file-saved', onFileSaved);
    };
  }, [zip, validatePackage]);

  return {
    validationReport,
    validatePackage,
  };
}

export default useProjectValidation;

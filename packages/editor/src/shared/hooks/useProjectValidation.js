/*
 * ---------------------------------------------------------------
 *     PixoSpritz – Editor – Project Validation Hook (ED-01/ED-05)
 * ---------------------------------------------------------------
 * Runs the unified preflight validator (`runPreflightValidation`)
 * against the active package whenever the archive, manifest, or
 * dirty paths change, feeding one report to both the Problems
 * dock and the Export gate.
 */

import { useState, useCallback, useEffect } from 'react';
import { runPreflightValidation } from '../../core/validation/preflightValidator.js';

export function useProjectValidation({ zip, manifestData, dirtyPaths }) {
  const [validationReport, setValidationReport] = useState(null);

  const validatePackage = useCallback(async () => {
    if (!zip) {
      setValidationReport(null);
      return null;
    }
    const errors = [];
    const warnings = [];
    const issues = [];
    try {
      const report = await runPreflightValidation(zip);
      for (const issue of report?.issues || []) {
        const path = issue.filePath || issue.path || 'package';
        const severity = issue.severity === 'error' ? 'error' : 'warning';
        const msg = `${path}: ${issue.message}`;
        issues.push({
          severity,
          code: issue.code || 'preflight',
          path,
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
        message: `Validation check skipped: ${err.message}`,
      });
    }
    const next = { errors, warnings, issues };
    setValidationReport(next);
    return next;
  }, [zip]);

  useEffect(() => {
    if (!zip) {
      setValidationReport(null);
      return;
    }
    void validatePackage();
  }, [zip, manifestData, validatePackage, dirtyPaths]);

  return {
    validationReport,
    validatePackage,
  };
}

export default useProjectValidation;

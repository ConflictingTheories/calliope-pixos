import { useState, useCallback } from 'react';

/**
 * Centralized modal open/close state manager for PixoSpritz Studio (ED-04).
 */
export function useModalManager(initialState = {}) {
  const [modals, setModals] = useState(() => ({ ...initialState }));

  const openModal = useCallback((name, payload = true) => {
    setModals(prev => ({ ...prev, [name]: payload }));
  }, []);

  const closeModal = useCallback(name => {
    setModals(prev => ({ ...prev, [name]: false }));
  }, []);

  const toggleModal = useCallback(name => {
    setModals(prev => ({ ...prev, [name]: !prev[name] }));
  }, []);

  const isOpen = useCallback(name => Boolean(modals[name]), [modals]);

  return {
    modals,
    openModal,
    closeModal,
    toggleModal,
    isOpen,
  };
}

export default useModalManager;

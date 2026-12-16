import { useState, useCallback } from 'react';

const DEFAULT_MODAL_STATE = {
  showWizard: false,
  helpHubOpen: false,
  paletteOpen: false,
  globalSearchOpen: false,
  shortcutsOpen: false,
  creatorGateOpen: false,
  projectSettingsOpen: false,
  avatarViewerOpen: false,
  portalEditorOpen: false,
  behaviorEditorOpen: false,
  lightEditorOpen: false,
  menuEditorOpen: false,
  triggerDrawerOpen: false,
  assetImportOpen: false,
  newFileDialogOpen: false,
  newNpcDialogOpen: false,
  newRoomDialogOpen: false,
  newPortalDialogOpen: false,
  newQuestDialogOpen: false,
  showConsole: false,
  showMoreStart: false,
};

/**
 * Centralized modal, dialog, and panel visibility controller for PixoSpritz Studio (ED-01).
 * Owns all shell modal open flags and their associated payload/context states.
 * @param {Object} [initialState] - Initial state.
 * @returns {Record<string, any>}
 */
export function useModalManager(initialState = {}) {
  const [modals, setModals] = useState(() => ({ ...DEFAULT_MODAL_STATE, ...initialState }));

  // Associated modal payload/context states
  const [startIntent, setStartIntent] = useState(null);
  const [creatorGateReason, setCreatorGateReason] = useState('');
  const [initialPack, setInitialPack] = useState(null);
  const [assetImportInitialFormat, setAssetImportInitialFormat] = useState(null);
  const [avatarViewerData, setAvatarViewerData] = useState(null);
  const [selectedMode, setSelectedMode] = useState(null);
  const [selectedShader, setSelectedShader] = useState(null);
  const [selectedBehaviorObjectId, setSelectedBehaviorObjectId] = useState(null);
  const [newFileInitialTemplate, setNewFileInitialTemplate] = useState('pxs');
  const [newNpcContext, setNewNpcContext] = useState(null);
  const [newRoomContext, setNewRoomContext] = useState(null);
  const [newPortalContext, setNewPortalContext] = useState(null);
  const [projectSettingsSection, setProjectSettingsSection] = useState('general');

  const openModal = useCallback((name, payload = true) => {
    setModals(prev => ({ ...prev, [name]: payload }));
  }, []);

  const closeModal = useCallback(name => {
    setModals(prev => ({ ...prev, [name]: false }));
  }, []);

  const toggleModal = useCallback(name => {
    setModals(prev => ({ ...prev, [name]: !prev[name] }));
  }, []);

  const setModal = useCallback((name, next) => {
    setModals(prev => ({
      ...prev,
      [name]: typeof next === 'function' ? next(Boolean(prev[name])) : Boolean(next),
    }));
  }, []);

  const isOpen = useCallback(name => Boolean(modals[name]), [modals]);

  const handleWizardClose = useCallback(() => {
    setModals(prev => ({ ...prev, showWizard: false }));
    try {
      localStorage.setItem('pixospritz_wizard_seen', '1');
    } catch {
      /* ignore storage restrictions */
    }
  }, []);

  const openPackImport = useCallback((loadedPack = null) => {
    setInitialPack(loadedPack);
    setAssetImportInitialFormat('pack');
    setModals(prev => ({ ...prev, assetImportOpen: true }));
  }, []);

  const closeAssetImport = useCallback(() => {
    setModals(prev => ({ ...prev, assetImportOpen: false }));
    setInitialPack(null);
    setAssetImportInitialFormat(null);
  }, []);

  return {
    modals,
    openModal,
    closeModal,
    toggleModal,
    setModal,
    isOpen,
    handleWizardClose,
    openPackImport,
    closeAssetImport,
    // Individual flags for ergonomic consumption
    showWizard: Boolean(modals.showWizard),
    setShowWizard: useCallback(v => setModal('showWizard', v), [setModal]),
    helpHubOpen: Boolean(modals.helpHubOpen),
    setHelpHubOpen: useCallback(v => setModal('helpHubOpen', v), [setModal]),
    paletteOpen: Boolean(modals.paletteOpen),
    setPaletteOpen: useCallback(v => setModal('paletteOpen', v), [setModal]),
    globalSearchOpen: Boolean(modals.globalSearchOpen),
    setGlobalSearchOpen: useCallback(v => setModal('globalSearchOpen', v), [setModal]),
    shortcutsOpen: Boolean(modals.shortcutsOpen),
    setShortcutsOpen: useCallback(v => setModal('shortcutsOpen', v), [setModal]),
    creatorGateOpen: Boolean(modals.creatorGateOpen),
    setCreatorGateOpen: useCallback(v => setModal('creatorGateOpen', v), [setModal]),
    projectSettingsOpen: Boolean(modals.projectSettingsOpen),
    setProjectSettingsOpen: useCallback(v => setModal('projectSettingsOpen', v), [setModal]),
    avatarViewerOpen: Boolean(modals.avatarViewerOpen),
    setAvatarViewerOpen: useCallback(v => setModal('avatarViewerOpen', v), [setModal]),
    portalEditorOpen: Boolean(modals.portalEditorOpen),
    setPortalEditorOpen: useCallback(v => setModal('portalEditorOpen', v), [setModal]),
    behaviorEditorOpen: Boolean(modals.behaviorEditorOpen),
    setBehaviorEditorOpen: useCallback(v => setModal('behaviorEditorOpen', v), [setModal]),
    lightEditorOpen: Boolean(modals.lightEditorOpen),
    setLightEditorOpen: useCallback(v => setModal('lightEditorOpen', v), [setModal]),
    menuEditorOpen: Boolean(modals.menuEditorOpen),
    setMenuEditorOpen: useCallback(v => setModal('menuEditorOpen', v), [setModal]),
    triggerDrawerOpen: Boolean(modals.triggerDrawerOpen),
    setTriggerDrawerOpen: useCallback(v => setModal('triggerDrawerOpen', v), [setModal]),
    assetImportOpen: Boolean(modals.assetImportOpen),
    setAssetImportOpen: useCallback(v => setModal('assetImportOpen', v), [setModal]),
    newFileDialogOpen: Boolean(modals.newFileDialogOpen),
    setNewFileDialogOpen: useCallback(v => setModal('newFileDialogOpen', v), [setModal]),
    newNpcDialogOpen: Boolean(modals.newNpcDialogOpen),
    setNewNpcDialogOpen: useCallback(v => setModal('newNpcDialogOpen', v), [setModal]),
    newRoomDialogOpen: Boolean(modals.newRoomDialogOpen),
    setNewRoomDialogOpen: useCallback(v => setModal('newRoomDialogOpen', v), [setModal]),
    newPortalDialogOpen: Boolean(modals.newPortalDialogOpen),
    setNewPortalDialogOpen: useCallback(v => setModal('newPortalDialogOpen', v), [setModal]),
    newQuestDialogOpen: Boolean(modals.newQuestDialogOpen),
    setNewQuestDialogOpen: useCallback(v => setModal('newQuestDialogOpen', v), [setModal]),
    showConsole: Boolean(modals.showConsole),
    setShowConsole: useCallback(v => setModal('showConsole', v), [setModal]),
    showMoreStart: Boolean(modals.showMoreStart),
    setShowMoreStart: useCallback(v => setModal('showMoreStart', v), [setModal]),
    // Payload/context state
    startIntent,
    setStartIntent,
    creatorGateReason,
    setCreatorGateReason,
    initialPack,
    setInitialPack,
    assetImportInitialFormat,
    setAssetImportInitialFormat,
    avatarViewerData,
    setAvatarViewerData,
    selectedMode,
    setSelectedMode,
    selectedShader,
    setSelectedShader,
    selectedBehaviorObjectId,
    setSelectedBehaviorObjectId,
    newFileInitialTemplate,
    setNewFileInitialTemplate,
    newNpcContext,
    setNewNpcContext,
    newRoomContext,
    setNewRoomContext,
    newPortalContext,
    setNewPortalContext,
    projectSettingsSection,
    setProjectSettingsSection,
  };
}

export default useModalManager;

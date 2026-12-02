const STORAGE_KEY = 'studysphere.pcNotification';
const CHANGE_EVENT = 'studysphere-pc-notification';

export const readPcNotificationEnabled = () => {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'off') return false;
    if (value === 'on') return true;
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  } catch (error) {
    return false;
  }
};

export const writePcNotificationEnabled = (enabled) => {
  localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  window.dispatchEvent(new Event(CHANGE_EVENT));
};

export const watchPcNotificationEnabled = (onChange) => {
  const notify = () => onChange(readPcNotificationEnabled());
  window.addEventListener(CHANGE_EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    window.removeEventListener('storage', notify);
  };
};

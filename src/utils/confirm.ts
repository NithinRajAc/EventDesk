import { showAppAlert } from '@/utils/appAlert';

export function confirmAction(
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void
): void {
  showAppAlert({
    title,
    message,
    tone: 'danger',
    icon: 'trash-outline',
    buttons: [
      { text: 'Cancel', style: 'cancel' },
      { text: confirmLabel, style: 'destructive', onPress: onConfirm },
    ],
  });
}

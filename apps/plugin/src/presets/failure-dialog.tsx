import { Button, Dialog } from '@soundor/components';

import { dialogStyles } from './dialog-styles';

export interface Failure {
  title: string;
  message: string;
}

export function FailureDialog({
  failure,
  onClose,
}: {
  failure: Failure | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={failure !== null} onOpenChange={onClose}>
      <Dialog.Content size="sm" styles={dialogStyles}>
        <Dialog.Title>{failure?.title ?? ''}</Dialog.Title>
        <Dialog.Description>{failure?.message}</Dialog.Description>
        <Dialog.Actions>
          <Button onPress={onClose}>OK</Button>
        </Dialog.Actions>
      </Dialog.Content>
    </Dialog>
  );
}

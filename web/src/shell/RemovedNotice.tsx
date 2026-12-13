import { Alert, Text } from '@mantine/core';
import { useApp } from '../state';

/**
 * One line each for the options an old link had that a version removed (`REMOVED_PARAMS` in route.ts). The route has already taken
 * them out of the address; this says so once. The next navigation, or the close button, clears it.
 */
export function RemovedNotice() {
  const { notices, dismissNotices } = useApp();
  if (!notices.length) return null;
  return (
    <Alert color="yellow" variant="light" mb="md" withCloseButton onClose={dismissNotices} closeButtonLabel="Dismiss" role="status" data-testid="removed-note">
      {notices.map((n) => <Text key={n} size="sm">{n}</Text>)}
    </Alert>
  );
}

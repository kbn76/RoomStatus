export const STATUSES = [
  { label: 'Available', color: '#10B981', icon: 'checkmark-circle' },
  { label: 'Busy', color: '#F59E0B', icon: 'time' },
  { label: 'Do Not Disturb', color: '#EF4444', icon: 'remove-circle' },
  { label: 'Away', color: '#06B6D4', icon: 'walk' },
] as const;

export type RoomStatus = (typeof STATUSES)[number]['label'];
export type StatusOption = (typeof STATUSES)[number];

export function getStatusOption(status: string): StatusOption {
  return STATUSES.find((option) => option.label === status) ?? STATUSES[0];
}

export function nextStatus(status: RoomStatus): RoomStatus {
  const index = STATUSES.findIndex((option) => option.label === status);
  return STATUSES[(index + 1) % STATUSES.length].label;
}

export function nextSelectedStatus(status: RoomStatus, selected: readonly RoomStatus[]): RoomStatus {
  if (selected.length === 0) return status;
  const index = selected.indexOf(status);
  return selected[(index + 1) % selected.length] ?? selected[0];
}
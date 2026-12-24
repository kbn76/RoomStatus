import type { RoomStatus } from '../../shared/statuses';

export type Room = {
  id: string;
  user_id: string;
  name: string;
  status: RoomStatus;
  updated_at: string;
};
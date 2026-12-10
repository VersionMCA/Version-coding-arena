import type { EventSession, EventStatus } from '@arena/shared';

export interface AdminService {
  getEvent(): Promise<EventSession>;
  setEventStatus(status: EventStatus): Promise<EventSession>;
  extendEvent(minutes: number): Promise<EventSession>;
}

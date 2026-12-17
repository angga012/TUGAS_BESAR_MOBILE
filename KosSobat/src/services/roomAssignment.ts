export type RoomOccupant = {
  id: string;
  room: string | null;
  floor: string | null;
};

export function parseRoomNumber(value: unknown): number | null {
  const normalized = String(value ?? '').trim();
  if (!/^[0-9]+$/.test(normalized)) return null;

  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function isRoomOccupied(
  residents: RoomOccupant[],
  room: number,
  floor: number,
  excludedResidentId?: string,
): boolean {
  return residents.some((resident) =>
    resident.id !== excludedResidentId
    && Number.parseInt(resident.room ?? '', 10) === room
    && Number.parseInt(resident.floor ?? '', 10) === floor);
}

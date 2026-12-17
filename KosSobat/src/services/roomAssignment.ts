export type RoomOccupant = {
  id: string;
  room: string | null;
  floor: string | null;
};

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

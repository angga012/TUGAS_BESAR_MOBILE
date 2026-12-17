import { isRoomOccupied, parseRoomNumber } from '../src/services/roomAssignment';

describe('parseRoomNumber', () => {
  it.each(['1', ' 1 ', 1, '001'])('parses valid room input %p', (value) => {
    expect(parseRoomNumber(value)).toBe(Number(value));
  });

  it.each(['', '1a', '1.5', null, undefined, Number.MAX_SAFE_INTEGER + 1])('rejects invalid room input %p', (value) => {
    expect(parseRoomNumber(value)).toBeNull();
  });
});

describe('isRoomOccupied', () => {
  const residents = [
    { id: 'resident-1', room: '4', floor: '2' },
    { id: 'resident-2', room: '4', floor: '1' },
    { id: 'resident-3', room: null, floor: null },
  ];

  it('treats a room and floor pair as occupied', () => {
    expect(isRoomOccupied(residents, 4, 2)).toBe(true);
    expect(isRoomOccupied(residents, 4, 1)).toBe(true);
  });

  it('allows the same room number on a different floor', () => {
    expect(isRoomOccupied(residents, 4, 3)).toBe(false);
  });

  it('recognizes room numbers with leading zeros as the same room', () => {
    expect(isRoomOccupied([{ id: 'resident-4', room: '04', floor: '02' }], 4, 2)).toBe(true);
  });

  it('ignores the resident currently being reassigned', () => {
    expect(isRoomOccupied(residents, 4, 2, 'resident-1')).toBe(false);
  });
});

import { registerApi } from '../src/services/supabaseAuth';
import { getSupabase } from '../src/services/supabase';

jest.mock('../src/services/supabase', () => ({ getSupabase: jest.fn() }));

const mockGetSupabase = getSupabase as jest.MockedFunction<typeof getSupabase>;

describe('owner registration API', () => {
  it('sends owner, property, and room details as signup metadata', async () => {
    const signUp = jest.fn().mockResolvedValue({
      data: { user: { id: 'owner-1' }, session: null },
      error: null,
    });
    mockGetSupabase.mockReturnValue({ auth: { signUp } } as unknown as ReturnType<typeof getSupabase>);

    const result = await registerApi({
      email: '  OWNER@EXAMPLE.COM ',
      password: 'secure-password',
      phone: '+62 812-3456-7890',
      name: '  Pemilik Kos ',
      role: 'pemilik',
      boardingHouseName: 'Kos Melati',
      propertyAddress: 'Jl. Melati 1',
      propertyType: 'putri',
      roomCount: 12,
      floorCount: 3,
      rooms: [{ number: 'A1', floor: '1' }, { number: 'A2', floor: '2' }],
    });

    expect(result.hasSession).toBe(false);
    expect(signUp).toHaveBeenCalledWith(expect.objectContaining({
      email: 'owner@example.com',
      options: { data: expect.objectContaining({
        role: 'pemilik',
        name: 'Pemilik Kos',
        boarding_house_name: 'Kos Melati',
        property_address: 'Jl. Melati 1',
        property_type: 'putri',
        room_count: 12,
        floor_count: 3,
        rooms: [{ number: 'A1', floor: '1' }, { number: 'A2', floor: '2' }],
      }) },
    }));
  });
});

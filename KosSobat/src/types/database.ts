export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type VerificationStatus = 'pending' | 'approved' | 'rejected';

type Table<Row, Required extends keyof Row = never> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<{
        id: string;
        role: 'penghuni' | 'pemilik';
        name: string;
        phone: string | null;
        room: string | null;
        floor: string | null;
        boarding_house_name: string | null;
        property_id: string | null;
        verification_status?: VerificationStatus | null;
        created_at: string;
      }, 'id' | 'role' | 'name'>;
      properties: Table<{
        id: string;
        owner_id: string;
        name: string;
        address: string;
        type: 'putra' | 'putri' | 'campur';
        room_count: number;
        floor_count: number;
        created_at: string;
      }, 'owner_id' | 'name' | 'address' | 'type'>;
      property_rooms: Table<{
        id: string;
        property_id: string;
        number: string;
        floor: string;
      }, 'property_id' | 'number' | 'floor'>;
      users: Table<{
        id: string;
        email: string;
        full_name: string;
        origin_address: string | null;
        phone: string | null;
        role: 'penghuni' | 'pemilik';
        activity_status: string | null;
        institution: string | null;
        room: string | null;
        floor: string | null;
        boarding_house_name: string | null;
        property_id: string | null;
        verification_status?: VerificationStatus | null;
        created_at: string;
      }, 'id' | 'email' | 'full_name' | 'role'>;
      resident_details: Table<{
        id: string;
        property_id: string;
        full_name: string;
        email: string | null;
        phone: string | null;
        origin_address: string | null;
        room: string | null;
        floor: string | null;
        requested_room?: string | null;
        requested_floor?: string | null;
        verification_status?: VerificationStatus | null;
        activity_status: string | null;
        institution: string | null;
        created_at: string;
      }, 'id' | 'property_id' | 'full_name'>;
      invoices: Table<{
        id: string;
        resident_id: string;
        period: string;
        total: number;
        due_date: string;
        status: 'unpaid' | 'pending' | 'paid';
        description: string | null;
        created_at: string;
        updated_at: string;
      }, 'resident_id' | 'period' | 'total' | 'due_date'>;
      announcements: Table<{
        id: string;
        property_id: string | null;
        category: 'penting' | 'agenda' | 'info';
        title: string;
        content: string;
        published_at: string;
        manager_note: string | null;
        created_by: string | null;
      }, 'title' | 'content'>;
      maintenance_reports: Table<{
        id: string;
        resident_id: string;
        property_id: string;
        title: string;
        description: string;
        status: 'baru' | 'diproses' | 'selesai';
        attachment_path: string | null;
        created_at: string;
        updated_at: string;
      }, 'resident_id' | 'property_id' | 'title' | 'description'>;
      payment_confirmations: Table<{
        id: string;
        invoice_id: string;
        resident_id: string;
        payment_method: string;
        proof_path: string | null;
        submitted_at: string;
      }, 'invoice_id' | 'resident_id' | 'payment_method'>;
      chat_messages: Table<{
        id: string;
        sender_id: string;
        recipient_id: string | null;
        content: string;
        created_at: string;
      }, 'sender_id' | 'content'>;
    };
    Views: Record<string, never>;
    Functions: {
      check_resident_room_availability: {
        Args: {
          p_boarding_house_name?: string | null;
          p_room?: string | null;
          p_floor?: string | null;
        };
        Returns: { available: boolean; message: string | null };
      };
      approve_resident_registration: {
        Args: {
          p_resident_id: string;
          p_room?: string | null;
          p_floor?: string | null;
        };
        Returns: {
          id: string;
          verification_status: VerificationStatus;
          room: string | null;
          floor: string | null;
        };
      };
      vacate_resident_room: {
        Args: {
          p_resident_id: string;
        };
        Returns: { vacated: boolean; id: string };
      };
      delete_resident_account: {
        Args: {
          p_resident_id: string;
        };
        Returns: { deleted: boolean; id: string };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

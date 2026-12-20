// Tipos escritos a mano a partir de supabase/migrations/001_base.sql y 002_telegram_link_tokens.sql.
// Mantener sincronizado con las migraciones.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppRole = 'superadmin' | 'abogado';
export type CaseStatus = 'activo' | 'archivado' | 'cerrado';
export type AlertKind = 'audiencia' | 'vencimiento' | 'reunion' | 'tramite' | 'otro';
export type AlertStatus = 'pendiente' | 'cumplida' | 'cancelada';
export type NotifChannel = 'email' | 'telegram';
export type NotifStatus = 'pendiente' | 'enviada' | 'error' | 'fallida';

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          role: AppRole;
          active: boolean;
          notify_email: boolean;
          notify_telegram: boolean;
          telegram_chat_id: number | null;
          created_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          role?: AppRole;
          active?: boolean;
          notify_email?: boolean;
          notify_telegram?: boolean;
          telegram_chat_id?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string | null;
          role?: AppRole;
          active?: boolean;
          notify_email?: boolean;
          notify_telegram?: boolean;
          telegram_chat_id?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      cases: {
        Row: {
          id: string;
          title: string;
          case_number: string | null;
          court: string | null;
          client_name: string | null;
          status: CaseStatus;
          drive_folder_id: string | null;
          description: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          case_number?: string | null;
          court?: string | null;
          client_name?: string | null;
          status?: CaseStatus;
          drive_folder_id?: string | null;
          description?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          case_number?: string | null;
          court?: string | null;
          client_name?: string | null;
          status?: CaseStatus;
          drive_folder_id?: string | null;
          description?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cases_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      case_members: {
        Row: {
          case_id: string;
          user_id: string;
          is_responsable: boolean;
          added_at: string;
        };
        Insert: {
          case_id: string;
          user_id: string;
          is_responsable?: boolean;
          added_at?: string;
        };
        Update: {
          case_id?: string;
          user_id?: string;
          is_responsable?: boolean;
          added_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'case_members_case_id_fkey';
            columns: ['case_id'];
            isOneToOne: false;
            referencedRelation: 'cases';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'case_members_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      case_views: {
        Row: {
          user_id: string;
          case_id: string;
          viewed_at: string;
        };
        Insert: {
          user_id: string;
          case_id: string;
          viewed_at?: string;
        };
        Update: {
          user_id?: string;
          case_id?: string;
          viewed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'case_views_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'case_views_case_id_fkey';
            columns: ['case_id'];
            isOneToOne: false;
            referencedRelation: 'cases';
            referencedColumns: ['id'];
          },
        ];
      };
      alerts: {
        Row: {
          id: string;
          case_id: string | null;
          title: string;
          kind: AlertKind;
          due_at: string;
          location: string | null;
          responsible_id: string | null;
          contact_person: string | null;
          notes: string | null;
          remind_days_before: number[];
          status: AlertStatus;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          case_id?: string | null;
          title: string;
          kind?: AlertKind;
          due_at: string;
          location?: string | null;
          responsible_id?: string | null;
          contact_person?: string | null;
          notes?: string | null;
          remind_days_before?: number[];
          status?: AlertStatus;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          case_id?: string | null;
          title?: string;
          kind?: AlertKind;
          due_at?: string;
          location?: string | null;
          responsible_id?: string | null;
          contact_person?: string | null;
          notes?: string | null;
          remind_days_before?: number[];
          status?: AlertStatus;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'alerts_case_id_fkey';
            columns: ['case_id'];
            isOneToOne: false;
            referencedRelation: 'cases';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'alerts_responsible_id_fkey';
            columns: ['responsible_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'alerts_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      alert_reminders: {
        Row: {
          id: string;
          alert_id: string;
          remind_at: string;
          processed_at: string | null;
        };
        Insert: {
          id?: string;
          alert_id: string;
          remind_at: string;
          processed_at?: string | null;
        };
        Update: {
          id?: string;
          alert_id?: string;
          remind_at?: string;
          processed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'alert_reminders_alert_id_fkey';
            columns: ['alert_id'];
            isOneToOne: false;
            referencedRelation: 'alerts';
            referencedColumns: ['id'];
          },
        ];
      };
      notification_log: {
        Row: {
          id: string;
          reminder_id: string;
          user_id: string;
          channel: NotifChannel;
          status: NotifStatus;
          attempts: number;
          last_error: string | null;
          sent_at: string | null;
        };
        Insert: {
          id?: string;
          reminder_id: string;
          user_id: string;
          channel: NotifChannel;
          status?: NotifStatus;
          attempts?: number;
          last_error?: string | null;
          sent_at?: string | null;
        };
        Update: {
          id?: string;
          reminder_id?: string;
          user_id?: string;
          channel?: NotifChannel;
          status?: NotifStatus;
          attempts?: number;
          last_error?: string | null;
          sent_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'notification_log_reminder_id_fkey';
            columns: ['reminder_id'];
            isOneToOne: false;
            referencedRelation: 'alert_reminders';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notification_log_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      case_notes: {
        Row: {
          id: string;
          case_id: string;
          drive_file_id: string | null;
          drive_file_name: string | null;
          body: string;
          author_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          case_id: string;
          drive_file_id?: string | null;
          drive_file_name?: string | null;
          body: string;
          author_id?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          case_id?: string;
          drive_file_id?: string | null;
          drive_file_name?: string | null;
          body?: string;
          author_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'case_notes_case_id_fkey';
            columns: ['case_id'];
            isOneToOne: false;
            referencedRelation: 'cases';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'case_notes_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      // Migracion 002. Solo accesible con service role.
      telegram_link_tokens: {
        Row: {
          id: string;
          token: string;
          user_id: string;
          expires_at: string;
          used_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          token?: string;
          user_id: string;
          expires_at: string;
          used_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          token?: string;
          user_id?: string;
          expires_at?: string;
          used_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'telegram_link_tokens_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      is_superadmin: { Args: Record<string, never>; Returns: boolean };
      is_case_member: { Args: { p_case: string }; Returns: boolean };
      create_case: {
        Args: {
          p_title: string;
          p_case_number?: string | null;
          p_court?: string | null;
          p_client_name?: string | null;
          p_description?: string | null;
          p_drive_folder_id?: string | null;
        };
        Returns: string;
      };
    };
    Enums: {
      app_role: AppRole;
      case_status: CaseStatus;
      alert_kind: AlertKind;
      alert_status: AlertStatus;
      notif_channel: NotifChannel;
      notif_status: NotifStatus;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database['public'];
export type Tables<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row'];
export type TablesInsert<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Update'];

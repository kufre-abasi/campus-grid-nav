export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          diff: Json | null
          entity: string
          entityId: string | null
          id: string
          orgId: string
          ts: string
          userId: string | null
        }
        Insert: {
          action: string
          diff?: Json | null
          entity: string
          entityId?: string | null
          id?: string
          orgId: string
          ts?: string
          userId?: string | null
        }
        Update: {
          action?: string
          diff?: Json | null
          entity?: string
          entityId?: string | null
          id?: string
          orgId?: string
          ts?: string
          userId?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      buildings: {
        Row: {
          campusGeocode: string | null
          campusId: string
          category: string
          code: string | null
          description: string | null
          faculty: string | null
          geocode: string | null
          id: string
          lat: number
          lng: number
          name: string
          orgId: string
          updatedAt: string
        }
        Insert: {
          campusGeocode?: string | null
          campusId: string
          category?: string
          code?: string | null
          description?: string | null
          faculty?: string | null
          geocode?: string | null
          id?: string
          lat?: number
          lng?: number
          name: string
          orgId: string
          updatedAt?: string
        }
        Update: {
          campusGeocode?: string | null
          campusId?: string
          category?: string
          code?: string | null
          description?: string | null
          faculty?: string | null
          geocode?: string | null
          id?: string
          lat?: number
          lng?: number
          name?: string
          orgId?: string
          updatedAt?: string
        }
        Relationships: [
          {
            foreignKeyName: "buildings_campusId_fkey"
            columns: ["campusId"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "buildings_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      campuses: {
        Row: {
          address: string | null
          centerLat: number
          centerLng: number
          code: string | null
          createdAt: string
          gridCols: number
          gridRows: number
          gridSizeM: number
          id: string
          name: string
          orgId: string
          published: boolean
          publishedAt: string | null
          updatedAt: string
          version: number
        }
        Insert: {
          address?: string | null
          centerLat?: number
          centerLng?: number
          code?: string | null
          createdAt?: string
          gridCols?: number
          gridRows?: number
          gridSizeM?: number
          id?: string
          name: string
          orgId: string
          published?: boolean
          publishedAt?: string | null
          updatedAt?: string
          version?: number
        }
        Update: {
          address?: string | null
          centerLat?: number
          centerLng?: number
          code?: string | null
          createdAt?: string
          gridCols?: number
          gridRows?: number
          gridSizeM?: number
          id?: string
          name?: string
          orgId?: string
          published?: boolean
          publishedAt?: string | null
          updatedAt?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "campuses_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      features: {
        Row: {
          campusId: string
          category: string
          color: string | null
          createdBy: string | null
          geocode: string | null
          geojson: Json
          id: string
          name: string
          orgId: string
          type: string
          updatedAt: string
        }
        Insert: {
          campusId: string
          category?: string
          color?: string | null
          createdBy?: string | null
          geocode?: string | null
          geojson: Json
          id?: string
          name: string
          orgId: string
          type?: string
          updatedAt?: string
        }
        Update: {
          campusId?: string
          category?: string
          color?: string | null
          createdBy?: string | null
          geocode?: string | null
          geojson?: Json
          id?: string
          name?: string
          orgId?: string
          type?: string
          updatedAt?: string
        }
        Relationships: [
          {
            foreignKeyName: "features_campusId_fkey"
            columns: ["campusId"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "features_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      grid_jobs: {
        Row: {
          attempts: number
          campusId: string
          createdAt: string
          cursor: number
          done: number
          error: string | null
          finishedAt: string | null
          id: string
          inserted: number
          kind: string
          orgId: string
          params: Json
          phase: string
          renumbered: number
          status: string
          total: number
          updatedAt: string
          userId: string | null
        }
        Insert: {
          attempts?: number
          campusId: string
          createdAt?: string
          cursor?: number
          done?: number
          error?: string | null
          finishedAt?: string | null
          id?: string
          inserted?: number
          kind?: string
          orgId: string
          params: Json
          phase?: string
          renumbered?: number
          status?: string
          total?: number
          updatedAt?: string
          userId?: string | null
        }
        Update: {
          attempts?: number
          campusId?: string
          createdAt?: string
          cursor?: number
          done?: number
          error?: string | null
          finishedAt?: string | null
          id?: string
          inserted?: number
          kind?: string
          orgId?: string
          params?: Json
          phase?: string
          renumbered?: number
          status?: string
          total?: number
          updatedAt?: string
          userId?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grid_jobs_campusId_fkey"
            columns: ["campusId"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grid_jobs_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      grids: {
        Row: {
          campusId: string
          centerLat: number
          centerLng: number
          col: number
          geocode: string
          id: string
          label: string | null
          notes: string | null
          orgId: string
          row: number
          updatedAt: string
          version: number
        }
        Insert: {
          campusId: string
          centerLat?: number
          centerLng?: number
          col?: number
          geocode: string
          id?: string
          label?: string | null
          notes?: string | null
          orgId: string
          row?: number
          updatedAt?: string
          version?: number
        }
        Update: {
          campusId?: string
          centerLat?: number
          centerLng?: number
          col?: number
          geocode?: string
          id?: string
          label?: string | null
          notes?: string | null
          orgId?: string
          row?: number
          updatedAt?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "grids_campusId_fkey"
            columns: ["campusId"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grids_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      import_jobs: {
        Row: {
          campusId: string | null
          createdAt: string
          createdCount: number
          errorCount: number
          errors: Json | null
          filename: string | null
          id: string
          kind: string
          orgId: string
          status: string
          totalRows: number
          updatedCount: number
          userId: string | null
        }
        Insert: {
          campusId?: string | null
          createdAt?: string
          createdCount?: number
          errorCount?: number
          errors?: Json | null
          filename?: string | null
          id?: string
          kind: string
          orgId: string
          status?: string
          totalRows?: number
          updatedCount?: number
          userId?: string | null
        }
        Update: {
          campusId?: string | null
          createdAt?: string
          createdCount?: number
          errorCount?: number
          errors?: Json | null
          filename?: string | null
          id?: string
          kind?: string
          orgId?: string
          status?: string
          totalRows?: number
          updatedCount?: number
          userId?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "import_jobs_campusId_fkey"
            columns: ["campusId"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_jobs_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          createdAt: string
          id: string
          orgId: string
          role: Database["public"]["Enums"]["org_role"]
          userId: string
        }
        Insert: {
          createdAt?: string
          id?: string
          orgId: string
          role?: Database["public"]["Enums"]["org_role"]
          userId: string
        }
        Update: {
          createdAt?: string
          id?: string
          orgId?: string
          role?: Database["public"]["Enums"]["org_role"]
          userId?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_invites: {
        Row: {
          acceptedAt: string | null
          createdAt: string
          email: string
          id: string
          orgId: string
          role: Database["public"]["Enums"]["org_role"]
          token: string
        }
        Insert: {
          acceptedAt?: string | null
          createdAt?: string
          email: string
          id?: string
          orgId: string
          role?: Database["public"]["Enums"]["org_role"]
          token?: string
        }
        Update: {
          acceptedAt?: string | null
          createdAt?: string
          email?: string
          id?: string
          orgId?: string
          role?: Database["public"]["Enums"]["org_role"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_invites_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          createdAt: string
          id: string
          name: string
          slug: string
        }
        Insert: {
          createdAt?: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          createdAt?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatarUrl: string | null
          createdAt: string
          displayName: string | null
          email: string
          id: string
        }
        Insert: {
          avatarUrl?: string | null
          createdAt?: string
          displayName?: string | null
          email: string
          id: string
        }
        Update: {
          avatarUrl?: string | null
          createdAt?: string
          displayName?: string | null
          email?: string
          id?: string
        }
        Relationships: []
      }
      rooms: {
        Row: {
          attributes: Json | null
          buildingId: string | null
          campusId: string
          capacity: number | null
          category: string
          code: string | null
          department: string | null
          faculty: string | null
          floor: string | null
          geocode: string | null
          id: string
          lat: number | null
          lng: number | null
          name: string
          orgId: string
          updatedAt: string
        }
        Insert: {
          attributes?: Json | null
          buildingId?: string | null
          campusId: string
          capacity?: number | null
          category?: string
          code?: string | null
          department?: string | null
          faculty?: string | null
          floor?: string | null
          geocode?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          orgId: string
          updatedAt?: string
        }
        Update: {
          attributes?: Json | null
          buildingId?: string | null
          campusId?: string
          capacity?: number | null
          category?: string
          code?: string | null
          department?: string | null
          faculty?: string | null
          floor?: string | null
          geocode?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          orgId?: string
          updatedAt?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_buildingId_fkey"
            columns: ["buildingId"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_campusId_fkey"
            columns: ["campusId"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_orgId_fkey"
            columns: ["orgId"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_grid_extension: {
        Args: {
          p_assignments: Json
          p_campus: Json
          p_campus_id: string
          p_inserts: Json
          p_orphan_ids: string[]
        }
        Returns: Json
      }
      cancel_grid_job: { Args: { p_job_id: string }; Returns: undefined }
      enqueue_grid_extension: {
        Args: {
          p_campus: Json
          p_campus_id: string
          p_south: number
          p_west: number
        }
        Returns: string
      }
      extend_campus_grid: {
        Args: {
          p_campus: Json
          p_campus_id: string
          p_south: number
          p_west: number
        }
        Returns: Json
      }
      retry_grid_job: { Args: { p_job_id: string }; Returns: undefined }
    }
    Enums: {
      org_role: "VIEWER" | "EDITOR" | "ADMIN" | "OWNER"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      org_role: ["VIEWER", "EDITOR", "ADMIN", "OWNER"],
    },
  },
} as const

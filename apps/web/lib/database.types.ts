
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "access_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"created_by": string | null,"expires_at": string,"failed_attempts": number,"id": number,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"created_by"?: string | null,"expires_at": string,"failed_attempts"?: number,"id"?: never,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"failed_attempts"?: number,"id"?: never,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "access_codes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "access_codes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"comments": {
                  Row: {
                    "approved": boolean,"parse_issues": Json | null,"parsed_at": string | null,"parsed_rules": Json | null,"term_id": string,"text": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved"?: boolean,"parse_issues"?: Json | null,"parsed_at"?: string | null,"parsed_rules"?: Json | null,"term_id": string,"text"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "approved"?: boolean,"parse_issues"?: Json | null,"parsed_at"?: string | null,"parsed_rules"?: Json | null,"term_id"?: string,"text"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "created_at": string,"id": number,"message": string,"page": string,"term_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"message": string,"page"?: string,"term_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"message"?: string,"page"?: string,"term_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feedback_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"night_overrides": {
                  Row: {
                    "date": string,"forbidden_user_ids": (string)[],"is_weekend": boolean | null,"locked_user_ids": (string)[],"required_count": number | null,"term_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"forbidden_user_ids"?: (string)[],"is_weekend"?: boolean | null,"locked_user_ids"?: (string)[],"required_count"?: number | null,"term_id": string
                  }
                  Update: {
                    "date"?: string,"forbidden_user_ids"?: (string)[],"is_weekend"?: boolean | null,"locked_user_ids"?: (string)[],"required_count"?: number | null,"term_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "night_overrides_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    }
                  ]
                },"otp_requests": {
                  Row: {
                    "email": string,"failed_attempts": number,"id": number,"requested_at": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "email": string,"failed_attempts"?: number,"id"?: never,"requested_at"?: string,"used_at"?: string | null
                  }
                  Update: {
                    "email"?: string,"failed_attempts"?: number,"id"?: never,"requested_at"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"preferences": {
                  Row: {
                    "date": string,"kind": Database["public"]['Enums']["preference_kind"],"term_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"kind": Database["public"]['Enums']["preference_kind"],"term_id": string,"user_id": string
                  }
                  Update: {
                    "date"?: string,"kind"?: Database["public"]['Enums']["preference_kind"],"term_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "preferences_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "preferences_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"runs": {
                  Row: {
                    "created_by": string | null,"duration_ms": number | null,"feasibility_report": Json | null,"id": string,"schedules_found": number | null,"seed": number,"settings_snapshot": NonNullable<Json>,"started_at": string,"term_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_by"?: string | null,"duration_ms"?: number | null,"feasibility_report"?: Json | null,"id"?: string,"schedules_found"?: number | null,"seed": number,"settings_snapshot": NonNullable<Json>,"started_at"?: string,"term_id": string
                  }
                  Update: {
                    "created_by"?: string | null,"duration_ms"?: number | null,"feasibility_report"?: Json | null,"id"?: string,"schedules_found"?: number | null,"seed"?: number,"settings_snapshot"?: NonNullable<Json>,"started_at"?: string,"term_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "runs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "runs_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    }
                  ]
                },"schedules": {
                  Row: {
                    "assignments": NonNullable<Json>,"base_score": number,"comment_analysis": Json | null,"comment_score": number,"id": string,"is_published": boolean,"per_ra_stats": NonNullable<Json>,"rank": number,"rule_results": NonNullable<Json>,"run_id": string,"term_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignments": NonNullable<Json>,"base_score": number,"comment_analysis"?: Json | null,"comment_score"?: number,"id"?: string,"is_published"?: boolean,"per_ra_stats": NonNullable<Json>,"rank": number,"rule_results"?: NonNullable<Json>,"run_id": string,"term_id": string
                  }
                  Update: {
                    "assignments"?: NonNullable<Json>,"base_score"?: number,"comment_analysis"?: Json | null,"comment_score"?: number,"id"?: string,"is_published"?: boolean,"per_ra_stats"?: NonNullable<Json>,"rank"?: number,"rule_results"?: NonNullable<Json>,"run_id"?: string,"term_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "schedules_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "schedules_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    }
                  ]
                },"term_members": {
                  Row: {
                    "is_participating": boolean,"submitted_at": string | null,"term_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "is_participating"?: boolean,"submitted_at"?: string | null,"term_id": string,"user_id": string
                  }
                  Update: {
                    "is_participating"?: boolean,"submitted_at"?: string | null,"term_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "term_members_term_id_fkey"
      columns: ["term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "term_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"terms": {
                  Row: {
                    "created_at": string,"end_date": string,"id": string,"is_sandbox": boolean,"name": string,"settings": NonNullable<Json>,"start_date": string,"status": Database["public"]['Enums']["term_status"],"submission_deadline": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date": string,"id"?: string,"is_sandbox"?: boolean,"name": string,"settings"?: NonNullable<Json>,"start_date": string,"status"?: Database["public"]['Enums']["term_status"],"submission_deadline"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string,"id"?: string,"is_sandbox"?: boolean,"name"?: string,"settings"?: NonNullable<Json>,"start_date"?: string,"status"?: Database["public"]['Enums']["term_status"],"submission_deadline"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"users": {
                  Row: {
                    "active": boolean,"created_at": string,"email": string,"first_name": string,"id": string,"is_fake": boolean,"last_name": string,"role": Database["public"]['Enums']["user_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"email": string,"first_name": string,"id": string,"is_fake"?: boolean,"last_name"?: string,"role"?: Database["public"]['Enums']["user_role"]
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"email"?: string,"first_name"?: string,"id"?: string,"is_fake"?: boolean,"last_name"?: string,"role"?: Database["public"]['Enums']["user_role"]
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "can_edit_submission":
{ Args: { "t": string }; Returns: boolean
                           },
"is_active_user":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_term_member":
{ Args: { "t": string }; Returns: boolean
                           },
"roster_names":
{ Args: Record<PropertyKey, never>; Returns: {
              "first_name": string,"id": string,"last_name": string
            }[]
                           },
"set_submitted":
{ Args: { "submitted": boolean,"t": string }; Returns: string
                           },
"term_roster":
{ Args: { "t": string }; Returns: {
              "first_name": string,"id": string,"last_name": string
            }[]
                           }
          }
          Enums: {
            "preference_kind": "top"|"backup"|"blackout","term_status": "draft"|"collecting"|"generating"|"published","user_role": "admin"|"ra"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "preference_kind": ["top", "backup", "blackout"],"term_status": ["draft", "collecting", "generating", "published"],"user_role": ["admin", "ra"]
          }
        }
} as const

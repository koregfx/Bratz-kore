
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "catalog_overrides": {
                  Row: {
                    "admin_notes": string,"badges": Json | null,"brand": string | null,"character": string | null,"cover_override": string | null,"custom_variants": NonNullable<Json>,"doll_id": string,"extra_images": NonNullable<Json>,"generation": string | null,"hidden": boolean,"hidden_image_srcs": NonNullable<Json>,"line": string | null,"merge_mode": string | null,"merged_into_id": string | null,"source": string | null,"title": string | null,"type": string | null,"updated_at": string,"updated_by": string | null,"variant_label": string | null,"release_date": string | null,"year": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_notes"?: string,"badges"?: Json | null,"brand"?: string | null,"character"?: string | null,"cover_override"?: string | null,"custom_variants"?: NonNullable<Json>,"doll_id": string,"extra_images"?: NonNullable<Json>,"generation"?: string | null,"hidden"?: boolean,"hidden_image_srcs"?: NonNullable<Json>,"line"?: string | null,"merge_mode"?: string | null,"merged_into_id"?: string | null,"source"?: string | null,"title"?: string | null,"type"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"variant_label"?: string | null,"release_date"?: string | null,"year"?: number | null
                  }
                  Update: {
                    "admin_notes"?: string,"badges"?: Json | null,"brand"?: string | null,"character"?: string | null,"cover_override"?: string | null,"custom_variants"?: NonNullable<Json>,"doll_id"?: string,"extra_images"?: NonNullable<Json>,"generation"?: string | null,"hidden"?: boolean,"hidden_image_srcs"?: NonNullable<Json>,"line"?: string | null,"merge_mode"?: string | null,"merged_into_id"?: string | null,"source"?: string | null,"title"?: string | null,"type"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"variant_label"?: string | null,"release_date"?: string | null,"year"?: number | null
                  }
                  Relationships: [

                  ]
                },"profiles": {
                  Row: {
                    "card_size": number,"created_at": string,"default_backdrop": string,"default_sort": string,"default_view": string,"display_name": string,"favorite_brand": string,"id": string,"is_admin": boolean,"monthly_budget": number | null,"theme_accent": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_size"?: number,"created_at"?: string,"default_backdrop"?: string,"default_sort"?: string,"default_view"?: string,"display_name"?: string,"favorite_brand"?: string,"id": string,"is_admin"?: boolean,"monthly_budget"?: number | null,"theme_accent"?: string,"updated_at"?: string
                  }
                  Update: {
                    "card_size"?: number,"created_at"?: string,"default_backdrop"?: string,"default_sort"?: string,"default_view"?: string,"display_name"?: string,"favorite_brand"?: string,"id"?: string,"is_admin"?: boolean,"monthly_budget"?: number | null,"theme_accent"?: string,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                },"user_custom_dolls": {
                  Row: {
                    "brand": string | null,"character": string,"created_at": string,"id": string,"line": string,"title": string,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: string | null,"character"?: string,"created_at"?: string,"id": string,"line"?: string,"title": string,"type"?: string,"user_id": string
                  }
                  Update: {
                    "brand"?: string | null,"character"?: string,"created_at"?: string,"id"?: string,"line"?: string,"title"?: string,"type"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"user_doll_states": {
                  Row: {
                    "custom_cover_photo_id": string | null,"display_status": string,"doll_id": string,"fav": boolean,"last_shop_purchased_at": string | null,"last_shop_returned_at": string | null,"note": string,"owned": boolean,"shop_price": number | null,"shop_purchase_count": number,"shop_return_count": number,"updated_at": string,"user_id": string,"wish": boolean,"wish_added_at": string | null,"wish_link": string,"wish_priority": string,"wish_target_price": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "custom_cover_photo_id"?: string | null,"display_status"?: string,"doll_id": string,"fav"?: boolean,"last_shop_purchased_at"?: string | null,"last_shop_returned_at"?: string | null,"note"?: string,"owned"?: boolean,"shop_price"?: number | null,"shop_purchase_count"?: number,"shop_return_count"?: number,"updated_at"?: string,"user_id": string,"wish"?: boolean,"wish_added_at"?: string | null,"wish_link"?: string,"wish_priority"?: string,"wish_target_price"?: number | null
                  }
                  Update: {
                    "custom_cover_photo_id"?: string | null,"display_status"?: string,"doll_id"?: string,"fav"?: boolean,"note"?: string,"owned"?: boolean,"shop_price"?: number | null,"updated_at"?: string,"user_id"?: string,"wish"?: boolean,"wish_added_at"?: string | null,"wish_link"?: string,"wish_priority"?: string,"wish_target_price"?: number | null
                  }
                  Relationships: [

                  ]
                },"user_purchases": {
                  Row: {
                    "brand": string | null,"character": string | null,"condition": string,"cover": string | null,"created_at": string,"currency": string,"doll_id": string | null,"id": string,"line": string | null,"note": string,"price": number,"purchase_date": string,"store": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: string | null,"character"?: string | null,"condition"?: string,"cover"?: string | null,"created_at"?: string,"currency"?: string,"doll_id"?: string | null,"id": string,"line"?: string | null,"note"?: string,"price"?: number,"purchase_date": string,"store"?: string,"title": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "brand"?: string | null,"character"?: string | null,"condition"?: string,"cover"?: string | null,"created_at"?: string,"currency"?: string,"doll_id"?: string | null,"id"?: string,"line"?: string | null,"note"?: string,"price"?: number,"purchase_date"?: string,"store"?: string,"title": string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: []
                },"user_shop_states": {
                  Row: {
                    "accept_non_ndef_tap": boolean,"daily_points": number,"default_doll_price": number,"enabled": boolean,"last_daily_claim_date": string | null,"linked_card": Json | null,"points_balance": number,"require_linked_card": boolean,"require_physical_rfid": boolean,"rotation_log": NonNullable<Json>,"shop_name": string,"sound_enabled": boolean,"streak_days": number,"transactions": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accept_non_ndef_tap"?: boolean,"daily_points"?: number,"default_doll_price"?: number,"enabled"?: boolean,"last_daily_claim_date"?: string | null,"linked_card"?: Json | null,"points_balance"?: number,"require_linked_card"?: boolean,"require_physical_rfid"?: boolean,"rotation_log"?: NonNullable<Json>,"shop_name"?: string,"sound_enabled"?: boolean,"streak_days"?: number,"transactions"?: NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "accept_non_ndef_tap"?: boolean,"daily_points"?: number,"default_doll_price"?: number,"enabled"?: boolean,"last_daily_claim_date"?: string | null,"linked_card"?: Json | null,"points_balance"?: number,"require_linked_card"?: boolean,"require_physical_rfid"?: boolean,"shop_name"?: string,"sound_enabled"?: boolean,"streak_days"?: number,"transactions"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"user_goals": {
                  Row: {
                    "brand": string | null,"characters": NonNullable<Json>,"doll_ids": NonNullable<Json>,"id": string,"is_active": boolean,"lines": NonNullable<Json>,"name": string,"sort_order": number,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: string | null,"characters"?: NonNullable<Json>,"doll_ids"?: NonNullable<Json>,"id": string,"is_active"?: boolean,"lines"?: NonNullable<Json>,"name": string,"sort_order"?: number,"type"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "brand"?: string | null,"characters"?: NonNullable<Json>,"doll_ids"?: NonNullable<Json>,"id"?: string,"is_active"?: boolean,"lines"?: NonNullable<Json>,"name"?: string,"sort_order"?: number,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"user_photos": {
                  Row: {
                    "caption": string,"created_at": string,"doll_id": string,"height": number,"id": string,"name": string,"storage_path": string,"user_id": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "caption"?: string,"created_at"?: string,"doll_id": string,"height"?: number,"id": string,"name": string,"storage_path": string,"user_id": string,"width"?: number
                  }
                  Update: {
                    "caption"?: string,"created_at"?: string,"doll_id"?: string,"height"?: number,"id"?: string,"name"?: string,"storage_path"?: string,"user_id"?: string,"width"?: number
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "is_current_user_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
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
  "graphql_public": {
          Enums: {

          }
        },"public": {
          Enums: {

          }
        }
} as const

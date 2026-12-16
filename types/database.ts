export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type TournamentFormat =
  | 'swiss'
  | 'round_robin'
  | 'double_round_robin'
  | 'knockout'
  | 'double_elimination'
  | 'arena'
  | 'scheveningen'
  | 'team_swiss';

export type TournamentStatus =
  | 'draft'
  | 'registration'
  | 'running'
  | 'finished'
  | 'cancelled';

export type TournamentVisibility = 'public' | 'unlisted' | 'private';

export type GameResult =
  | 'white_win'
  | 'black_win'
  | 'draw'
  | 'white_forfeit_win'
  | 'black_forfeit_win'
  | 'double_forfeit'
  | 'bye'
  | 'half_point_bye'
  | 'zero_point_bye'
  | 'unplayed';

export type PlayerStatus = 'active' | 'withdrawn';
export type TeamRole = 'regular' | 'substitute';
export type TeamStatus = 'active' | 'withdrawn';

export type RoundStatus = 'draft' | 'published' | 'completed';

export interface CoArbiterInfo {
  id: string;
  userId?: string;
  email: string;
  name?: string;
  role: 'chief_arbiter' | 'arbiter' | 'deputy_arbiter';
  status: 'active' | 'invited' | 'revoked';
  inviteToken?: string;
  createdAt: string;
}

export type TieBreakType =
  | 'buchholz'
  | 'buchholz_cut1'
  | 'buchholz_cut2'
  | 'median_buchholz'
  | 'sonneborn_berger'
  | 'wins'
  | 'direct_encounter'
  | 'progressive'
  | 'koya'
  | 'games_with_black'
  | 'aroc'
  | 'aroc_cut1'
  | 'performance_rating';

export interface PendingResultReport {
  gameId: string;
  result: 'white_win' | 'draw' | 'black_win';
  reportedAt: string;
}

export interface PublicHomepageConfig {
  enabled: boolean;
  headline?: string;
  announcement?: string;
  schedule?: string;
  prizes?: string;
  contact?: string;
  /** Tournament staff, one per line. */
  staff?: string;
}

export interface PlayerPortalTokenRow {
  player_id: string;
  tournament_id: string;
  token: string;
  created_at: string;
}

export interface TournamentNoticeRow {
  id: string;
  tournament_id: string;
  title: string;
  body: string;
  created_by: string | null;
  created_at: string;
  /** null = sent to all participants; otherwise only these player ids. */
  recipient_player_ids: string[] | null;
  email_rule: 'off' | 'fallback' | 'all';
  email_sent_count: number;
}

export interface ParticipantContactRow {
  id: string;
  tournament_id: string;
  registration_id: string | null;
  player_id: string | null;
  email: string;
  created_at: string;
}

export interface PushSubscriptionRow {
  id: string;
  tournament_id: string;
  player_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
}

export interface LandingPage {
  enabled: boolean;
  /** Show only this content on the overview, without the automatic blocks. */
  onlyContent?: boolean;
  bannerUrl?: string | null;
  /** Markdown. */
  content?: string;
  buttons?: { label: string; url: string }[];
}

export interface TournamentSettings {
  winPoints: number;
  drawPoints: number;
  byePoints: number;
  firstRound: 'random' | 'seeded';
  tieBreaks: TieBreakType[];
  allowLateEntry: boolean;
  accelerated?: boolean;
  registrationToken?: string;
  registrationOpen?: boolean;
  /** Email players the draw on release and results after each round. Default off: emails are sent by hand. */
  autoRoundEmails?: boolean;
  publicDraws?: boolean;
  publicResults?: boolean;
  publicStandings?: boolean;
  publicParticipants?: boolean;
  /** Team events: the individual player tab is released separately from the team tab. */
  publicPlayerStandings?: boolean;
  /** Organizer's schedule, shown on the public page. Dates and times are local to the venue. */
  /** Organizer-written landing page shown at the top of the public page. */
  landing?: LandingPage;
  events?: { id: string; date: string; time: string; title: string }[];
  requireCheckIn?: boolean;
  allowSelfCheckIn?: boolean;
  roundPairingMethods?: Record<string, string>;
  checkedInPlayerIds?: string[];
  /** Round number -> player ids who are away for that round. */
  roundUnavailable?: Record<string, string[]>;
  pendingRegistrations?: any[];
  arbiterInviteToken?: string;
  coArbiters?: CoArbiterInfo[];
  pendingResultReports?: Record<string, PendingResultReport>;
  publicHomepage?: PublicHomepageConfig;
}


export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
        };
      };
      tournaments: {
        Row: {
          id: string;
          owner_id: string;
          slug: string;
          name: string;
          description: string | null;
          format: TournamentFormat;
          status: TournamentStatus;
          visibility: TournamentVisibility;
          total_rounds: number;
          current_round: number;
          time_control: string | null;
          venue: string | null;
          start_date: string | null;
          settings: TournamentSettings;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          slug: string;
          name: string;
          description?: string | null;
          format: TournamentFormat;
          status?: TournamentStatus;
          visibility?: TournamentVisibility;
          total_rounds: number;
          current_round?: number;
          time_control?: string | null;
          venue?: string | null;
          start_date?: string | null;
          settings?: TournamentSettings;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          slug?: string;
          name?: string;
          description?: string | null;
          format?: TournamentFormat;
          status?: TournamentStatus;
          visibility?: TournamentVisibility;
          total_rounds?: number;
          current_round?: number;
          time_control?: string | null;
          venue?: string | null;
          start_date?: string | null;
          settings?: TournamentSettings;
          created_at?: string;
        };
      };
      tournament_members: {
        Row: {
          tournament_id: string;
          user_id: string;
          role: string;
          created_at: string;
        };
        Insert: {
          tournament_id: string;
          user_id: string;
          role?: string;
          created_at?: string;
        };
        Update: {
          tournament_id?: string;
          user_id?: string;
          role?: string;
          created_at?: string;
        };
      };
      teams: {
        Row: {
          id: string;
          tournament_id: string;
          name: string;
          seed: number | null;
          status: TeamStatus;
          captain_player_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          name: string;
          seed?: number | null;
          status?: TeamStatus;
          captain_player_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          name?: string;
          seed?: number | null;
          status?: TeamStatus;
          captain_player_id?: string | null;
          created_at?: string;
        };
      };
      players: {
        Row: {
          id: string;
          tournament_id: string;
          user_id: string | null;
          team_id: string | null;
          team_role: TeamRole | null;
          name: string;
          rating: number | null;
          club: string | null;
          fide_id?: string | null;
          title?: string | null;
          federation?: string | null;
          birth_year?: number | null;
          seed: number | null;
          status: PlayerStatus;
          checked_in: boolean;
          withdrawn_after_round: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          user_id?: string | null;
          team_id?: string | null;
          team_role?: TeamRole | null;
          name: string;
          rating?: number | null;
          club?: string | null;
          fide_id?: string | null;
          title?: string | null;
          federation?: string | null;
          birth_year?: number | null;
          seed?: number | null;
          status?: PlayerStatus;
          checked_in?: boolean;
          withdrawn_after_round?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          user_id?: string | null;
          team_id?: string | null;
          team_role?: TeamRole | null;
          name?: string;
          rating?: number | null;
          club?: string | null;
          fide_id?: string | null;
          title?: string | null;
          federation?: string | null;
          birth_year?: number | null;
          seed?: number | null;
          status?: PlayerStatus;
          checked_in?: boolean;
          withdrawn_after_round?: number | null;
          created_at?: string;
        };
      };
      rounds: {
        Row: {
          id: string;
          tournament_id: string;
          number: number;
          status: RoundStatus;
          bracket: string | null;
          pairing_method: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          number: number;
          status?: RoundStatus;
          bracket?: string | null;
          pairing_method?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          number?: number;
          status?: RoundStatus;
          bracket?: string | null;
          pairing_method?: string | null;
          created_at?: string;
        };
      };
      games: {
        Row: {
          id: string;
          tournament_id: string;
          round_id: string;
          board: number;
          white_id: string | null;
          black_id: string | null;
          result: GameResult;
          pgn: string | null;
          played_at: string | null;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          round_id: string;
          board: number;
          white_id?: string | null;
          black_id?: string | null;
          result?: GameResult;
          pgn?: string | null;
          played_at?: string | null;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          round_id?: string;
          board?: number;
          white_id?: string | null;
          black_id?: string | null;
          result?: GameResult;
          pgn?: string | null;
          played_at?: string | null;
        };
      };
      tournament_registrations: {
        Row: {
          id: string;
          tournament_id: string;
          name: string;
          rating: number | null;
          club: string | null;
          email: string | null;
          phone: string | null;
          notes: string | null;
          status: 'pending' | 'approved' | 'rejected';
          created_at: string;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          name: string;
          rating?: number | null;
          club?: string | null;
          email?: string | null;
          phone?: string | null;
          notes?: string | null;
          status?: 'pending' | 'approved' | 'rejected';
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          name?: string;
          rating?: number | null;
          club?: string | null;
          email?: string | null;
          phone?: string | null;
          notes?: string | null;
          status?: 'pending' | 'approved' | 'rejected';
          created_at?: string;
        };
      };
      tournament_arbiter_invites: {
        Row: {
          id: string;
          tournament_id: string;
          email: string | null;
          token: string;
          role: string;
          invited_by: string | null;
          status: 'pending' | 'accepted' | 'revoked';
          created_at: string;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          email?: string | null;
          token: string;
          role?: string;
          invited_by?: string | null;
          status?: 'pending' | 'accepted' | 'revoked';
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          email?: string | null;
          token?: string;
          role?: string;
          invited_by?: string | null;
          status?: 'pending' | 'accepted' | 'revoked';
          created_at?: string;
        };
      };
      player_portal_tokens: {
        Row: PlayerPortalTokenRow;
        Insert: {
          player_id: string;
          tournament_id: string;
          token: string;
          created_at?: string;
        };
        Update: {
          player_id?: string;
          tournament_id?: string;
          token?: string;
          created_at?: string;
        };
      };
      tournament_notices: {
        Row: TournamentNoticeRow;
        Insert: {
          id?: string;
          tournament_id: string;
          title: string;
          body: string;
          created_by?: string | null;
          created_at?: string;
          recipient_player_ids?: string[] | null;
          email_rule?: 'off' | 'fallback' | 'all';
          email_sent_count?: number;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          title?: string;
          body?: string;
          created_by?: string | null;
          created_at?: string;
          email_rule?: 'off' | 'fallback' | 'all';
          email_sent_count?: number;
        };
      };
      participant_contacts: {
        Row: ParticipantContactRow;
        Insert: {
          id?: string;
          tournament_id: string;
          registration_id?: string | null;
          player_id?: string | null;
          email: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          registration_id?: string | null;
          player_id?: string | null;
          email?: string;
          created_at?: string;
        };
      };
      push_subscriptions: {
        Row: PushSubscriptionRow;
        Insert: {
          id?: string;
          tournament_id: string;
          player_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tournament_id?: string;
          player_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          user_agent?: string | null;
          created_at?: string;
        };
      };
    };

    Views: Record<string, never>;
    Functions: {
      is_tournament_admin: {
        Args: { t_id: string };
        Returns: boolean;
      };
      resolve_player_portal: {
        Args: { p_slug: string; p_token: string };
        Returns: { player_id: string; tournament_id: string }[];
      };
      upsert_push_subscription: {
        Args: {
          p_portal_token: string;
          p_endpoint: string;
          p_p256dh: string;
          p_auth: string;
          p_user_agent?: string | null;
        };
        Returns: undefined;
      };
      delete_push_subscription: {
        Args: {
          p_portal_token: string;
          p_endpoint: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      tournament_format: TournamentFormat;
      tournament_status: TournamentStatus;
      visibility: TournamentVisibility;
      game_result: GameResult;
      player_status: PlayerStatus;
      round_status: RoundStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}

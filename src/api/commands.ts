import { invoke } from "@tauri-apps/api/core";
import { language } from "../lib/i18n";
import type {
  AdStatus,
  ApiErrorKind,
  Category,
  Channel,
  ChannelAbout,
  ChannelPlans,
  ChannelStanding,
  Challenge,
  ChannelReward,
  DropCampaign,
  InventoryItem,
  Reveal,
  Streak,
  ChannelUser,
  ChatIdentity,
  ClipSort,
  PinRoom,
  RewardDraft,
  VodAccess,
  ClipSource,
  ClipTime,
  Clip,
  ChatMessage,
  ChatModes,
  EmoteSet,
  FollowedChannel,
  GrabTarget,
  LiveCard,
  Me,
  Page,
  PanelDraft,
  PicturePlace,
  Profile,
  Appeal,
  BanRow,
  ChannelGoal,
  ManagedReward,
  Poll,
  Prediction,
  RedemptionList,
  StreamHealth,
  TeamRole,
  SearchResult,
  StreamInfo,
  Vod,
  VodSource,
  WebLinks,
} from "./types";

const KINDS: readonly ApiErrorKind[] = [
  "network",
  "notFound",
  "unauthorized",
  "blocked",
  "rateLimited",
  "invalid",
  "internal",
];

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  constructor(kind: ApiErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = "ApiError";
  }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e && typeof e === "object" && "kind" in e) {
    const kind = KINDS.find((k) => k === e.kind);
    const message = "message" in e && typeof e.message === "string" ? e.message : "";
    if (kind) return new ApiError(kind, message);
  }
  return new ApiError("internal", e instanceof Error ? e.message : String(e));
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toApiError(e);
  }
}

export const api = {
  challenges: () => call<Challenge[]>("rewards_challenges"),
  claimChallenge: (id: string) => call<Reveal>("rewards_claim_challenge", { id }),
  streak: () => call<Streak>("rewards_streak"),
  drops: () => call<DropCampaign[]>("rewards_drops"),
  claimDrop: (campaignId: string, rewardId: string) => call<void>("rewards_claim_drop", { campaignId, rewardId }),
  inventory: () => call<InventoryItem[]>("rewards_inventory"),
  markRewardsSeen: (ids: string[]) => call<void>("rewards_mark_seen", { ids }),
  channelRewards: (slug: string) => call<ChannelReward[]>("channel_rewards", { slug }),
  redeemReward: (slug: string, rewardId: string, message: string, transactionId: string) =>
    call<void>("redeem_reward", { slug, rewardId, message, transactionId }),
  /** The signed-in person's own bio and social accounts. */
  profile: () => call<Profile>("profile"),
  profileSet: (profile: Profile) => call<void>("profile_set", { profile }),
  /** Puts a picture in Kick's store; the answer names it for `pictureSet` and `panelSave`. */
  pictureUpload: async (picture: Blob, moving = false) => {
    try {
      return await invoke<string>("picture_upload", new Uint8Array(await picture.arrayBuffer()), { headers: moving ? { "x-moving": "1" } : {} });
    } catch (e) {
      throw toApiError(e);
    }
  },
  pictureSet: (place: PicturePlace, upload: string) => call<string | null>("picture_set", { place, upload }),
  panelSave: (slug: string, draft: PanelDraft) => call<void>("panel_save", { slug, draft }),
  panelDelete: (id: number) => call<void>("panel_delete", { id }),
  panelsOrder: (ids: number[]) => call<void>("panels_order", { ids }),
  channelStanding: (channelId: number, slug: string, username: string) =>
    call<ChannelStanding>("channel_standing", { channelId, slug, username }),
  /** `fresh` replaces a connection that brings no XP. */
  watchPresence: (channelId: number | null, livestreamId: number | null, fresh = false) => call<void>("watch_presence", { channelId, livestreamId, fresh }),
  viewerLevel: () => call<{ level: number; progressXp: number | null; xpToNextLevel: number | null; badge: string | null }>("viewer_level"),
  channelPoints: (slug: string) => call<number>("channel_points", { slug }),
  channelGet: (slug: string) => call<Channel>("channel_get", { slug }),
  /** Just the live stream's address; `notFound` when the channel is offline. */
  livePlayback: (slug: string) => call<string>("live_playback", { slug }),
  /** What YouTube, Spotify or SoundCloud calls a song link. */
  linkTitle: (url: string) => call<{ title: string; author: string | null }>("link_title", { url }),
  channelVideos: (slug: string) => call<Vod[]>("channel_videos", { slug }),
  channelAbout: (slug: string) => call<ChannelAbout>("channel_about", { slug }),
  liveRecording: (channelId: number) => call<Vod>("live_recording", { channelId }),
  vodSource: (channelId: number, id: string) => call<VodSource>("vod_source", { channelId, id }),
  vodChat: (channelId: number, startMs: number) => call<ChatMessage[]>("vod_chat", { channelId, startMs }),
  channelClips: (slug: string, sort: ClipSort, time: ClipTime) =>
    call<Clip[]>("channel_clips", { slug, sort, time }),
  clipsPage: (slug: string, sort: ClipSort, cursor: string | null = null) => call<Page<Clip>>("clips_page", { slug, sort, cursor }),
  deleteClip: (id: string) => call<null>("clip_delete", { id }),
  setVod: (channelId: number, id: string, change: { title?: string; access?: VodAccess }) => call<null>("vod_set", { channelId, id, ...change }),
  deleteVod: (channelId: number, id: string) => call<null>("vod_delete", { channelId, id }),
  pinVod: (channelId: number, id: string, on: boolean) => call<null>("vod_pin", { channelId, id, on }),
  pinRoom: (channelId: number) => call<PinRoom>("vod_pin_room", { channelId }),
  clipSource: (id: string) => call<ClipSource>("clip_source", { id }),
  clipGet: (id: string) => call<Clip>("clip_get", { id }),
  /** `id` as in the broadcast's kick.com address. */
  vodGet: (slug: string, id: string) => call<Vod>("vod_get", { slug, id }),
  /** The address KickFlex was opened with from outside, once. */
  linkTake: () => call<string | null>("link_take"),
  openInBrowser: (url: string) => call<void>("open_in_browser", { url }),
  /** Kick links clicked in other programs. */
  webLinks: () => call<WebLinks>("web_links"),
  webLinksSet: (on: boolean) => call<WebLinks>("web_links_set", { on }),
  webLinksBrowser: (id: string) => call<WebLinks>("web_links_browser", { id }),
  /** Shows KickFlex among Windows' default apps. */
  webLinksChoose: () => call<void>("web_links_choose"),
  livestreams: (opts: { category?: string; language?: string; cursor?: string } = {}) =>
    call<Page<LiveCard>>("livestreams", opts),
  categoriesTop: () => call<Category[]>("categories_top", {}),
  search: (query: string) => call<SearchResult>("search", { query }),
  chatHistory: (channelId: number) => call<ChatMessage[]>("chat_history", { channelId }),
  channelEmotes: (slug: string) => call<EmoteSet[]>("channel_emotes", { slug }),

  channelUser: (slug: string, username: string) => call<ChannelUser>("channel_user", { slug, username }),
  fontFamilies: () => call<string[]>("font_families", {}),
  chatRules: (slug: string) => call<string>("chat_rules", { slug }),

  grabStart: (id: number, target: GrabTarget, name: string[], height: number | null) =>
    call<null>("grab_start", { id, target, name, height }),
  grabControl: (id: number, action: "stop" | "pause" | "resume") => call<null>("grab_control", { id, action }),
  /** `name` must be ASCII: it travels as a header next to the raw image. */
  screenshotSave: (name: string, png: ArrayBuffer) =>
    invoke<string>("screenshot_save", png, { headers: { "x-name": name } }).catch((e: unknown) => {
      throw toApiError(e);
    }),

  authStatus: () => call<Me | null>("auth_status", {}),
  authLogin: (google: boolean) => call<Me>("auth_login", { language, google }),
  authLogout: () => call<null>("auth_logout", {}),
  followedList: (refresh = false) => call<FollowedChannel[]>("followed_list", { refresh }),
  followSet: (slug: string, follow: boolean) => call<null>("follow_set", { slug, follow }),
  /** Opens what a follow or an unfollow goes through, so the press itself is quick. */
  followReady: (follow: boolean) => call<null>("follow_ready", { follow }),
  followConfirm: (slug: string, follow: boolean) => call<null>("follow_confirm", { slug, follow, language }),
  channelPlans: (slug: string) => call<ChannelPlans>("channel_plans", { slug }),
  /** Resolves when Kick's payment window closes: true once Kick counted the subscription or the gift. */
  subscribeOpen: (channelId: number, slug: string, gift: boolean) => call<boolean>("subscribe_open", { channelId, slug, gift, language }),
  /** Windows voice typing, into the focused field. False if it couldn't be opened. */
  voiceTyping: () => invoke<boolean>("voice_typing"),
  /** The desktop behind the window, blurred (Clear theme). */
  windowClear: (on: boolean) => invoke<void>("window_clear", { on }),
  /** `clientRef` is a UUID that comes back with the message. */
  chatSend: (channelId: number, content: string, clientRef: string, replyTo?: string) =>
    call<null>("chat_send", { channelId, content, clientRef, replyTo: replyTo ?? null }),
  chatIdentity: (channelId: number, userId: number) => call<ChatIdentity>("chat_identity", { channelId, userId }),
  /** `color: null` keeps the current one. `badges` are the keys worn from now on. */
  setChatIdentity: (channelId: number, userId: number, color: string | null, badges: string[]) =>
    call<ChatIdentity>("chat_identity_set", { channelId, userId, color, badges }),
  moderate: (slug: string, username: string, action: "timeout" | "ban" | "unban", minutes: number | null, reason: string | null) =>
    call<null>("moderate", { slug, username, action, minutes, reason }),
  chatClear: (slug: string) => call<null>("chat_clear", { slug }),
  chatDelete: (channelId: number, messageId: string) => call<null>("chat_delete", { channelId, messageId }),
  chatPin: (channelId: number, slug: string, messageId: string, minutes: number | null) =>
    call<null>("chat_pin", { channelId, slug, messageId, minutes }),
  /** `value`: seconds for slow mode, minutes followed for followers mode. Returns the modes Kick reports. */
  chatMode: (channelId: number, mode: "slow" | "followers" | "subscribers" | "emotes", on: boolean, value: number | null) =>
    call<ChatModes>("chat_mode", { channelId, mode, on, value }),

  streamInfo: (slug: string) => call<StreamInfo>("stream_info", { slug }),
  /** Only the given parts change. */
  setStreamInfo: (slug: string, change: { title?: string; categoryId?: number; mature?: boolean }) =>
    call<StreamInfo>("stream_info_set", { slug, ...change }),
  redemptions: (slug: string) => call<RedemptionList>("redemptions", { slug }),
  /** Rejecting gives the points back. Returns the ids Kick could not settle. */
  decideRedemptions: (slug: string, ids: string[], accept: boolean) => call<string[]>("redemptions_decide", { slug, ids, accept }),
  /** `null`: none is running. */
  poll: (slug: string) => call<Poll | null>("poll", { slug }),
  startPoll: (slug: string, title: string, options: string[], seconds: number) => call<Poll | null>("poll_start", { slug, title, options, seconds }),
  /** Takes it off the chat, result and all. */
  endPoll: (slug: string) => call<null>("poll_end", { slug }),
  /** One vote each; Kick doesn't let it be changed. */
  votePoll: (slug: string, option: number) => call<null>("poll_vote", { slug, option }),
  betPrediction: (slug: string, outcome: string, points: number) => call<Prediction | null>("prediction_bet", { slug, outcome, points }),
  /** The running one or the last. */
  prediction: (slug: string) => call<Prediction | null>("prediction", { slug }),
  startPrediction: (slug: string, title: string, outcomes: string[], seconds: number) =>
    call<Prediction | null>("prediction_start", { slug, title, outcomes, seconds }),
  /** `cancelled` gives every point back; `resolved` needs the winning outcome. */
  settlePrediction: (slug: string, id: string, to: "locked" | "resolved" | "cancelled", winner: string | null = null) =>
    call<Prediction | null>("prediction_settle", { slug, id, to, winner }),
  raid: (slug: string, target: string) => call<null>("raid", { slug, target }),
  managedRewards: (slug: string) => call<ManagedReward[]>("rewards_managed", { slug }),
  pauseReward: (slug: string, id: string, paused: boolean) => call<null>("reward_pause", { slug, id, paused }),
  /** `id: null` makes a new one. */
  saveReward: (slug: string, id: string | null, draft: RewardDraft) => call<null>("reward_save", { slug, id, draft }),
  deleteReward: (slug: string, id: string) => call<null>("reward_delete", { slug, id }),
  /** `null`: Kick doesn't say. */
  pointsOn: (slug: string) => call<boolean | null>("points_on", { slug }),
  setPoints: (slug: string, on: boolean) => call<null>("points_set", { slug, on }),
  bans: (slug: string) => call<BanRow[]>("bans", { slug }),
  appeals: (channelId: number) => call<Appeal[]>("appeals", { channelId }),
  settleAppeal: (channelId: number, id: string, approve: boolean) => call<null>("appeal_settle", { channelId, id, approve }),
  bannedWords: (channelId: number) => call<string[]>("banned_words", { channelId }),
  setBannedWord: (channelId: number, word: string, on: boolean) => call<null>("banned_word_set", { channelId, word, on }),
  rolePeople: (slug: string, role: TeamRole) => call<string[]>("role_people", { slug, role }),
  setRole: (slug: string, role: TeamRole, username: string, on: boolean) => call<null>("role_set", { slug, role, username, on }),
  goals: (slug: string) => call<ChannelGoal[]>("goals", { slug }),
  /** `days: null` counts the channel's total; a number counts what comes in until then. */
  startGoal: (slug: string, kind: string, target: number, days: number | null) => call<ChannelGoal[]>("goal_start", { slug, kind, target, days }),
  endGoal: (slug: string, id: string) => call<null>("goal_end", { slug, id }),
  streamHealth: (channelId: number) => call<StreamHealth | null>("stream_health", { channelId }),
  subscriberCount: (slug: string) => call<number>("subscriber_count", { slug }),
  adStatus: () => call<AdStatus>("ad_status", {}),
  adBreak: (slug: string, seconds: number) => call<null>("ad_break", { slug, id: crypto.randomUUID(), seconds }),

  chatJoin: (channelId: number, chatroomId: number) => call<null>("chat_join", { channelId, chatroomId }),
  chatLeave: (channelId: number) => call<null>("chat_leave", { channelId }),
};

import { createClient, hasSupabaseConfig } from '../utils/supabase/client.js';

export const UPLOAD_MIN_ACCOUNT_DAYS = 3;
export const UPLOAD_COOLDOWN_HOURS = 3;

export const STAFF_RANKS = ['Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'];
export const STAFF_RANKS_BAN = ['Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner'];

const DEFAULT_OWNER_CONFIG = {
  featureFlags: {
    directExecute: true,
      userSignups: true,
      commenting: true,
      scriptUploading: true,
      maintenanceMode: false,
      discordVerification: false
  },
  blacklists: { words: ['badword1', 'scamlink'], ips: [] },
  automod: {
    enabled: true,
    autoFilterSpam: true,
    requireVerificationToPostHubs: false,
    maxScriptsPerDay: 5
  },
  discordMigrate: {
    guildId: '123456789012345678',
    roleMapping: {
      'Trial Staff': '', Staff: '', 'Head Admin': '',
      Developer: '', 'Co-Owner': '', Owner: ''
    },
    syncStatus: 'Disconnected'
  }
};

const PUBLIC_PROFILE_COLUMNS = 'id, username, bio, rank, verified, avatar_url, join_date, join_date_display, last_username_change, followers, following, last_seen';
const SCRIPT_COLUMNS = 'id, title, description, code, uploader, views, likes, dislikes, favorites, thumbnail_url, roblox_game_id, roblox_thumbnail_url, supported_games, key_system, key_link, script_type, game_name, verified_script, changelog, edited_at, edited_by, created_at';
const COMMENT_COLUMNS = 'id, script_id, username, content, likes, dislikes, replies, created_at';
const EXECUTOR_COLUMNS = 'id, name, status, version, unc, level, description, download_url, icon';
const REPORT_COLUMNS = 'id, script_id, script_title, reported_by, reason, status, created_at';
const AUDIT_LOG_COLUMNS = 'id, action, target, actor, created_at';
const BANNED_USER_COLUMNS = 'username';
const DELETED_SCRIPT_COLUMNS = 'id, data, deleted_at, deleted_by, delete_reason';
const NOTIFICATION_COLUMNS = 'id, type, sender, script_id, script_title, comment_content, reason, read, created_at';

function rowToUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    bio: row.bio || '',
    rank: row.rank || 'User',
    verified: !!row.verified,
    avatarUrl: row.avatar_url,
    discordLinked: !!row.discord_linked,
    discordUsername: row.discord_username || '',
    joinDate: row.join_date_display || new Date(row.join_date).toLocaleDateString(),
    joinDateISO: row.join_date,
    lastUsernameChange: row.last_username_change,
    followers: row.followers || [],
    following: row.following || [],
    lastSeen: row.last_seen,
    status: getPresenceStatus(row.last_seen)
  };
}

function userToRow(user) {
  const row = {
    id: user.id,
    username: user.username,
    bio: user.bio,
    avatar_url: user.avatarUrl,
    discord_linked: user.discordLinked,
    discord_username: user.discordUsername,
    last_username_change: user.lastUsernameChange,
    followers: user.followers || [],
    following: user.following || [],
    last_seen: user.lastSeen
  };
  return row;
}

function rowToScript(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    code: row.code,
    uploader: row.uploader,
    views: row.views || 0,
    likes: row.likes || [],
    dislikes: row.dislikes || [],
    favorites: row.favorites || [],
    thumbnailUrl: row.thumbnail_url,
    robloxGameId: row.roblox_game_id,
    robloxThumbnailUrl: row.roblox_thumbnail_url,
    supportedGames: row.supported_games || [],
    keySystem: row.key_system,
    keyLink: row.key_link,
    scriptType: row.script_type,
    gameName: row.game_name,
    type: row.script_type,
    verifiedScript: row.verified_script,
    changelog: row.changelog,
    editedAt: row.edited_at,
    editedBy: row.edited_by,
    timestamp: row.created_at
  };
}

function scriptToRow(script) {
  return {
    id: script.id,
    title: script.title,
    description: script.description,
    code: script.code,
    uploader: script.uploader,
    views: script.views || 0,
    likes: script.likes || [],
    dislikes: script.dislikes || [],
    favorites: script.favorites || [],
    thumbnail_url: script.thumbnailUrl,
    roblox_game_id: script.robloxGameId,
    roblox_thumbnail_url: script.robloxThumbnailUrl,
    supported_games: script.supportedGames || [],
    key_system: script.keySystem,
    key_link: script.keyLink,
    script_type: script.scriptType || script.type,
    game_name: script.gameName,
    verified_script: script.verifiedScript,
    changelog: script.changelog,
    edited_at: script.editedAt,
    edited_by: script.editedBy,
    created_at: script.timestamp || script.uploadDate || script.created_at
  };
}

function getPresenceStatus(lastSeen) {
  if (!lastSeen) return 'offline';
  const minutes = (Date.now() - new Date(lastSeen).getTime()) / 60000;
  if (minutes < 5) return 'online';
  if (minutes < 30) return 'idle';
  return 'offline';
}

function rowToComment(row) {
  return {
    id: row.id,
    scriptId: row.script_id,
    username: row.username,
    content: row.content,
    timestamp: row.created_at,
    likes: row.likes || [],
    dislikes: row.dislikes || [],
    replies: row.replies || []
  };
}

function commentToRow(comment) {
  return {
    id: comment.id,
    script_id: comment.scriptId,
    username: comment.username,
    content: comment.content,
    likes: comment.likes || [],
    dislikes: comment.dislikes || [],
    replies: comment.replies || [],
    created_at: comment.timestamp
  };
}

function rowToExecutor(row) {
  return {
    name: row.name,
    status: row.status,
    version: row.version,
    unc: row.unc,
    level: row.level,
    description: row.description,
    downloadUrl: row.download_url,
    icon: row.icon
  };
}

class Database {
  constructor() {
    this.supabase = createClient();
    this.offlineMode = !hasSupabaseConfig;
    this.cache = {
      users: [],
      scripts: [],
      comments: [],
      executors: [],
      reports: [],
      auditLogs: [],
      ownerConfig: { ...DEFAULT_OWNER_CONFIG },
      bannedUsers: [],
      deletedScripts: [],
      notifications: {},
      viewedScripts: new Set()
    };
    this._currentUser = null;
    this._authEmail = '';
    this._authCreatedAt = '';
    this._passwordRecovery = false;
    this._viewedLoaded = false;
    this._presenceTimer = null;
    this._syncTimer = null;
    this.initError = null;
    this._isAuthenticating = false;
    this.ready = this._init();
  }

  async _init() {
    try {
      // Handle password recovery token in hash-routed URL
      // Supabase's detectSessionInUrl doesn't always handle fragments correctly in hash routers
      const hash = window.location.hash;
      if (hash.includes('type=recovery') || hash.includes('access_token=') || hash.includes('recovery_token=')) {
        console.log('[Database] Detected recovery/access token in hash fragment');
        this._passwordRecovery = true;
      }

      const { data: { session } } = await this.supabase.auth.getSession();
      if (session?.user) {
        this._authEmail = session.user.email || '';
        this._authCreatedAt = session.user.created_at || '';
        await this._loadProfile(session.user.id);
      }
      await this._loadAll();
      await this._loadViewedScripts();

      // No need for a separate refreshOwnerConfig here as _loadAll() already calls _loadOwnerConfig()
      
      this.supabase.auth.onAuthStateChange(async (event, session) => {
        if (event === 'PASSWORD_RECOVERY') {
          this._passwordRecovery = true;
          this._currentUser = null;
          this.cache.viewedScripts = new Set();
          window.dispatchEvent(new Event('auth-change'));
          return;
        }

        if (session?.user) {
          if (this._isAuthenticating) return;
          this._authEmail = session.user.email || '';
          this._authCreatedAt = session.user.created_at || '';
          await this._loadProfile(session.user.id);
          await this._loadViewedScripts();
          await this._loadAll();
          this._startPresenceHeartbeat();
        } else {
          this._currentUser = null;
          this._authEmail = '';
          this._authCreatedAt = '';
          this._passwordRecovery = false;
          this.cache.viewedScripts = new Set();
        }
        window.dispatchEvent(new Event('auth-change'));
      });

      this._subscribeRealtime();
      this._startFallbackSync();
      this._startPresenceHeartbeat();
    } catch (err) {
      this.initError = err.message || 'Failed to connect to Supabase';
      console.error('[Database] Initialization error:', err);
    }
  }

  _subscribeRealtime() {
    try {
      this.supabase
        .channel('scripthub-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'scripts' }, () => this._loadScripts())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => this._loadUsers())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => this._loadComments())
        .subscribe(status => {
          if (status === 'SUBSCRIBED') {
            console.log('[Database] Realtime connected');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            console.warn('[Database] Realtime unavailable, fallback sync will continue.');
          }
        });
    } catch (err) {
      console.warn('[Database] Realtime subscription failed, using fallback sync only:', err);
    }
  }

  _startFallbackSync() {
    if (this._syncTimer) return;
    const sync = async () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      try {
        await this._loadScripts();
        await this._loadUsers();
        await this._loadComments();
      } catch (err) {
        console.warn('[Database] Fallback sync skipped:', err?.message || err);
      }
    };

    sync();
    this._syncTimer = setInterval(sync, 60000);
  }

  async _loadProfile(userId) {
    console.log('[Database] Loading profile for user ID:', userId);
    const { data: authData } = await this.supabase.auth.getUser();
    this._authEmail = authData?.user?.email || this._authEmail || '';
    this._authCreatedAt = authData?.user?.created_at || this._authCreatedAt || '';
    const { data, error } = await this.supabase.rpc('get_my_profile');
    if (error) {
      console.error('[Database] Profile load error:', error);
      return;
    }
    const ownProfile = Array.isArray(data) ? data[0] : data;
    console.log('[Database] Profile loaded successfully:', ownProfile?.username);
    const profileRow = { ...ownProfile, id: userId };
    this._currentUser = rowToUser(profileRow);
    this._currentUser.authCreatedAt = this._authCreatedAt || this._currentUser.authCreatedAt || '';
    const idx = this.cache.users.findIndex(u => u.id === userId);
    const user = rowToUser(profileRow);
    user.authCreatedAt = this._authCreatedAt || user.authCreatedAt || '';
    if (idx >= 0) this.cache.users[idx] = user;
    else this.cache.users.push(user);
  }

  _startPresenceHeartbeat() {
    if (!this._currentUser) return;
    if (this._presenceTimer) return;
    this.updateMyPresence();
    this._presenceTimer = setInterval(() => this.updateMyPresence(), 120000);
  }

  async updateMyPresence() {
    if (!this._currentUser?.id) return;
    this._currentUser.lastSeen = new Date().toISOString();
    this._currentUser.status = 'online';
    // Use the RPC to update last_seen securely
    await this.supabase.rpc('update_my_profile', {});
  }

  async _loadAll() {
    const isStaff = this._currentUser &&
      ['Trial Staff', 'Staff', 'Head Admin', 'Developer', 'Co-Owner', 'Owner']
        .includes(this._currentUser.rank);

    // Staff-only tables are gated to avoid 401 errors for anonymous/regular users.
    // RLS on reports, audit_logs, deleted_scripts, and the raw owner_config row
    // only permits access for staff/owner roles.
    const loaders = [
      ['profiles', () => this._loadUsers()],
      ['scripts', () => this._loadScripts()],
      ['comments', () => this._loadComments()],
      ['executors', () => this._loadExecutors()],
      ...(isStaff ? [
        ['reports', () => this._loadReports()],
        ['audit_logs', () => this._loadAuditLogs()],
        ['deleted_scripts', () => this._loadDeletedScripts()],
        ['owner_config', () => this._loadOwnerConfig()]
      ] : [
        ['owner_config_public', () => this._loadPublicOwnerConfig()]
      ]),
      ['banned_users', () => this._loadBannedUsers()]
    ];

    // Parallelize table loading for better performance
    await Promise.all(loaders.map(async ([table, loader]) => {
      try {
        await loader();
      } catch (err) {
        if (err.code === '42501' || err.message?.toLowerCase().includes('permission denied')) {
          console.warn(`[Database] Skipping ${table} load due to permissions.`);
          return;
        }
        if (err.message?.includes('schema cache') || err.message?.includes('does not exist')) {
          this.initError = `Table "${table}" not found. Run supabase/migrations/001_scripthub_schema.sql in your Supabase SQL Editor.`;
          return;
        }
        throw err;
      }
    }));
  }

  async _loadUsers() {
    const { data, error } = await this.supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS);
    if (error) throw new Error(error.message);
    this.cache.users = (data || []).map(rowToUser);
    if (this._currentUser) {
      const fresh = this.cache.users.find(u => u.username === this._currentUser.username);
      if (fresh) this._currentUser = { ...this._currentUser, ...fresh };
      if (!this.cache.users.some(u => u.id === this._currentUser.id)) {
        this.cache.users.push(this._currentUser);
      }
    }
  }

  async _loadScripts() {
    const { data, error } = await this.supabase.from('scripts').select(SCRIPT_COLUMNS).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    this.cache.scripts = (data || []).map(rowToScript);
  }

  async _loadComments() {
    const { data, error } = await this.supabase.from('comments').select(COMMENT_COLUMNS);
    if (error) throw new Error(error.message);
    this.cache.comments = (data || []).map(rowToComment);
  }

  async _loadExecutors() {
    const { data, error } = await this.supabase.from('executors').select(EXECUTOR_COLUMNS);
    if (error) throw new Error(error.message);
    this.cache.executors = (data || []).map(rowToExecutor);
  }

  async _loadReports() {
    const { data, error } = await this.supabase.from('reports').select(REPORT_COLUMNS);
    if (error) {
      if (error.code === '42501' || error.message?.toLowerCase().includes('permission denied')) {
        this.cache.reports = [];
        return;
      }
      throw new Error(error.message);
    }
    this.cache.reports = (data || []).map(r => ({
      id: r.id,
      scriptId: r.script_id,
      scriptTitle: r.script_title,
      reportedBy: r.reported_by,
      reason: r.reason,
      timestamp: r.created_at,
      status: r.status
    }));
  }

  async _loadAuditLogs() {
    const { data, error } = await this.supabase.from('audit_logs').select(AUDIT_LOG_COLUMNS).order('created_at', { ascending: false }).limit(100);
    if (error) {
      if (error.code === '42501' || error.message?.toLowerCase().includes('permission denied')) {
        this.cache.auditLogs = [];
        return;
      }
      throw new Error(error.message);
    }
    this.cache.auditLogs = (data || []).map(r => ({
      id: r.id,
      action: r.action,
      target: r.target,
      actor: r.actor,
      timestamp: r.created_at
    }));
  }

  async _loadBannedUsers() {
    try {
      const { data, error } = await this.supabase.from('banned_users').select(BANNED_USER_COLUMNS);
      if (error) {
        if (error.status === 401 || error.code === '42501') {
          this.cache.bannedUsers = [];
          return;
        }
        throw error;
      }
      this.cache.bannedUsers = (data || []).map(r => ({
        username: r.username,
        reason: r.reason || 'No reason provided',
        bannedBy: r.banned_by || '',
        timestamp: r.created_at || ''
      }));
    } catch (err) {
      console.warn('[Database] Banned users load skipped:', err.message);
      this.cache.bannedUsers = [];
    }
  }

  async _loadDeletedScripts() {
    const { data, error } = await this.supabase.from('deleted_scripts').select(DELETED_SCRIPT_COLUMNS);
    if (error) {
      if (error.code === '42501' || error.message?.toLowerCase().includes('permission denied')) {
        this.cache.deletedScripts = [];
        return;
      }
      throw new Error(error.message);
    }
    this.cache.deletedScripts = (data || []).map(r => ({
      ...r.data,
      deletedAt: r.deleted_at,
      deletedBy: r.deleted_by,
      deleteReason: r.delete_reason
    }));
  }

  async _loadPublicOwnerConfig() {
    // Public config via security definer RPC (no 401s)
    const { data: publicConfig } = await this.supabase.rpc('get_public_site_config');
    if (publicConfig) {
      this.cache.ownerConfig = {
        ...this.cache.ownerConfig,
        ...publicConfig,
        featureFlags: {
          ...this.cache.ownerConfig.featureFlags,
          ...(publicConfig.featureFlags || {})
        }
      };
    }
  }

  async _loadOwnerConfig() {
    // Full config including internal fields (only for admins)
    await this._loadPublicOwnerConfig();

    const { data, error } = await this.supabase.from('owner_config').select('config').eq('id', 'default').single();
    if (error) {
      if (
        error.code === 'PGRST116' ||
        error.code === '42501' ||
        error.status === 401 ||
        error.message?.toLowerCase().includes('permission') ||
        error.message?.toLowerCase().includes('unauthorized')
      ) return;
      throw new Error(error.message);
    }
    if (data?.config) this.cache.ownerConfig = {
      ...this.cache.ownerConfig,
      ...data.config,
      featureFlags: {
        ...this.cache.ownerConfig.featureFlags,
        ...(data.config.featureFlags || {})
      }
    };
  }

  async _loadViewedScripts() {
    const viewerKey = this._currentUser?.username || 'guest:anonymous';
    const { data, error } = await this.supabase
      .from('script_views')
      .select('script_id')
      .eq('viewer_key', viewerKey);
    if (error) {
      this.cache.viewedScripts = new Set();
      return;
    }
    this.cache.viewedScripts = new Set((data || []).map(r => r.script_id));
    this._viewedLoaded = true;
  }

  async _persistScript(script) {
    const isNew = !this.cache.scripts.some(s => s.id === script.id);
    const row = scriptToRow(script);
    
    // Use RPC function to bypass RLS issues
    const { error } = await this.supabase.rpc('upsert_script', {
      p_id: row.id,
      p_title: row.title,
      p_description: row.description,
      p_code: row.code,
      p_uploader: row.uploader,
      p_views: row.views,
      p_likes: row.likes,
      p_dislikes: row.dislikes,
      p_favorites: row.favorites,
      p_thumbnail_url: row.thumbnail_url,
      p_roblox_game_id: row.roblox_game_id,
      p_roblox_thumbnail_url: row.roblox_thumbnail_url,
      p_supported_games: row.supported_games,
      p_key_system: row.key_system,
      p_key_link: row.key_link,
      p_script_type: row.script_type,
      p_game_name: row.game_name,
      p_verified_script: row.verified_script,
      p_changelog: row.changelog,
      p_edited_at: row.edited_at,
      p_edited_by: row.edited_by,
      p_created_at: row.created_at
    });
    
    if (error) {
      console.error('[Database] Script persist error:', error);
      return { error };
    }
    
    if (isNew) {
      // Log to Discord (Securely via Edge Function)
      void this.triggerDiscordLog('post', {
        id: script.id,
        title: script.title,
        uploader: script.uploader,
        type: script.scriptType || script.type || 'Universal'
      });
    }
    return { success: true };
  }

  async _persistComment(comment) {
    const row = commentToRow(comment);
    // Try update first, then insert if not found, to avoid upsert which sometimes hits RLS issues
    const { error: updateError } = await this.supabase.from('comments').update(row).eq('id', row.id);
    
    if (updateError) {
      const { error: insertError } = await this.supabase.from('comments').insert(row);
      if (insertError) {
        console.error('[Database] Comment persist error:', insertError);
        return { error: insertError.message || 'Failed to save comment. Please try again.' };
      }
    }
    
    return { success: true };
  }

  async _persistUser(user) {
    if (!user.id) return { error: 'User ID is required' };
    
    // Use the secure RPC instead of direct table update to avoid RLS/permission issues
    const { error } = await this.supabase.rpc('update_my_profile', {
      new_username: user.username,
      new_bio: user.bio,
      new_avatar_url: user.avatarUrl,
      new_discord_linked: !!user.discordLinked,
      new_discord_username: user.discordUsername || ''
    });

    if (error) {
      console.error('[Database] Profile persist error:', error);
      return { error: error.message || 'Failed to save profile' };
    }
    return { success: true };
  }

  // --- Auth ---
  async signUp({ username, email, password, bio }) {
    console.log('[Database Auth] Sign-up attempt - username:', username);

    const { data: existing } = await this.supabase
      .from('profiles')
      .select('username')
      .ilike('username', username)
      .maybeSingle();
    
    if (existing) {
      console.warn('[Database Auth] Username already taken:', username);
      return { error: 'Username is already taken.' };
    }

    console.log('[Database Auth] Creating auth user via Supabase...');
    const { data, error } = await this.supabase.auth.signUp({
      email,
      password,
      options: { data: { username, bio: bio || "Hello, I'm new here!" } }
    });
    
    console.log('[Database Auth] signUp response:', { userId: data?.user?.id, error: !!error });

    if (error) {
      console.error('[Database Auth] Sign-up failed:', error);
      return { error: error.message };
    }

    if (data.user) {
      console.log('[Database Auth] Auth user created, waiting for profile trigger - ID:', data.user.id);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await this._loadUsers();
        if (this.getUser(username)) break;
        await new Promise(resolve => setTimeout(resolve, 300));
      }

      // Skip audit log during signup since user is not yet authenticated
      // await this.logAction('Register', 'Created a new account', username);
      
      // Log to Discord (Securely via Edge Function)
      void this.triggerDiscordLog('account', { username });

      // Don't sign out immediately - let the auth state handle the transition
      // await this.supabase.auth.signOut();
      return { user: data.user };
    }

    return { user: data.user };
  }

  async sendPasswordReset(email) {
    // Switch to OTP-based password reset (sends a 6-digit code)
    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false
      }
    });
    if (error) return { error: error.message };
    return { success: true, requireOTP: true, email };
  }

  async verifyResetCode(email, token) {
    // Verify the 6-digit code for password reset (recovery)
    const { data, error } = await this.supabase.auth.verifyOtp({
      email,
      token,
      type: 'recovery'
    });

    if (error) {
      // Try 'email' type as fallback if 'recovery' fails, 
      // as some Supabase configs treat OTP sign-in as recovery
      const fallback = await this.supabase.auth.verifyOtp({
        email,
        token,
        type: 'email'
      });
      if (fallback.error) return { error: fallback.error.message };
      return { success: true };
    }

    this._passwordRecovery = true;
    return { success: true };
  }

  async signIn(email, password) {
    console.log('[Database Auth] Sign-in attempt');
    this._isAuthenticating = true;

    // Critical fix: use email directly, not username lookup
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email,
      password
    });

    console.log('[Database Auth] signInWithPassword response:', { userId: data?.user?.id, error });

    if (error) {
      console.error('[Database Auth] Password auth failed:', error);
      this._isAuthenticating = false;
      return {
        error: error.message === 'Invalid login credentials'
          ? 'Incorrect email or password.'
          : error.message
      };
    }

    // Password auth succeeded, now trigger 2FA/OTP
    console.log('[Database Auth] Password verified, sending OTP');

    const { error: otpError } = await this.supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false
      }
    });

    console.log('[Database Auth] OTP send result:', { otpError });

    // Sign out to clear password session
    await this.supabase.auth.signOut();

    if (otpError) {
      console.error('[Database Auth] OTP send failed:', otpError);
      // If we hit a rate limit (429), the user might already have a valid code from a previous attempt.
      // We return requireOTP: true so the UI still transitions to the OTP entry form.
      if (otpError.status === 429 || otpError.message?.includes('rate limit') || otpError.message?.includes('seconds')) {
        // We still need the username for the OTP form, but profile isn't loaded yet.
        // Try to load it now.
        let fallbackUsername = email;
        try {
          const { data: profileData } = await this.supabase
            .from('profiles')
            .select('username')
            .eq('id', data.user.id)
            .single();
          if (profileData?.username) fallbackUsername = profileData.username;
        } catch (e) {
          console.warn('[Database Auth] Could not load fallback username for 429 error');
        }

        this._isAuthenticating = false;
        return { 
          requireOTP: true, 
          email, 
          username: fallbackUsername,
          message: 'A verification code was recently sent. Please check your inbox or wait before requesting a new one.'
        };
      }
      this._isAuthenticating = false;
      return { error: 'Failed to send verification code: ' + otpError.message };
    }

    // Load the profile to get username
    console.log('[Database Auth] Loading profile for user ID:', data.user.id);
    const { data: profileData, error: profileError } = await this.supabase
      .from('profiles')
      .select(PUBLIC_PROFILE_COLUMNS)
      .eq('id', data.user.id)
      .single();

    if (profileError) {
      console.error('[Database Auth] Profile load failed:', profileError);
      return {
        error: 'Profile not found. Please ensure your account is properly set up.'
      };
    }

    const profile = rowToUser({ ...profileData, email });
    console.log('[Database Auth] Profile loaded - username:', profile?.username);

    this._isAuthenticating = false;
    return {
      requireOTP: true,
      email,
      username: profile?.username || email
    };
  }

  async sendSignupOTP(email) {
    console.log('[Database Auth] Sending signup OTP');

    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true
      }
    });

    if (error) {
      console.error('[Database Auth] Signup OTP send failed:', error);
      return { error: error.message };
    }

    console.log('[Database Auth] Signup OTP sent successfully');
    return { success: true };
  }

  async verifySignupOTP(email, token) {
    console.log('[Database Auth] Verifying signup OTP');

    const { data, error } = await this.supabase.auth.verifyOtp({
      email,
      token,
      type: 'email'
    });

    console.log('[Database Auth] verifyOtp response:', { userId: data?.user?.id, error });

    if (error) {
      console.error('[Database Auth] Signup OTP verification failed:', error);
      return { error: error.message };
    }

    console.log('[Database Auth] Signup OTP verified successfully');
    if (data.user?.id) {
      await this._loadProfile(data.user.id);
      await this._loadViewedScripts();
    }
    return { verified: true, user: data.user };
  }

  async verifyLoginOTP(email, token, username) {
    console.log('[Database Auth] Verifying login OTP - username:', username);

    const { data, error } = await this.supabase.auth.verifyOtp({
      email,
      token,
      type: 'email'
    });

    console.log('[Database Auth] verifyOtp response:', { userId: data?.user?.id, error });

    if (error) {
      console.error('[Database Auth] Login OTP verification failed:', error);
      return { error: error.message };
    }

    console.log('[Database Auth] Login OTP verified, loading profile');
    await this._loadProfile(data.user.id);
    await this._loadViewedScripts();
    await this.logAction('Sign In', 'Logged into account (2FA verified)', username);

    console.log('[Database Auth] Current user set - username:', this._currentUser?.username);
    return { user: this._currentUser };
  }

  async resendLoginOTP(email) {
    console.log('[Database Auth] Resending login OTP');

    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false
      }
    });

    if (error) {
      console.error('[Database Auth] Resend OTP failed:', error);
      return { error: error.message };
    }

    console.log('[Database Auth] Resend OTP successful');
    return { success: true };
  }

  async verifyCurrentPassword(password) {
    if (!this._currentUser) return { error: 'Not logged in' };

    const email = this._authEmail || (await this.supabase.auth.getUser()).data?.user?.email || '';
    console.log('[Database Auth] Verifying current password for authenticated account');

    const { error } = await this.supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      console.error('[Database Auth] Password verification failed:', error);
      return { error: 'Incorrect password.' };
    }

    console.log('[Database Auth] Password verified successfully');
    return { success: true };
  }

  getCurrentUser() {
    if (!this._currentUser) return null;
    if (this.isBanned(this._currentUser.username)) {
      console.warn('[Database Auth] Current user is banned:', this._currentUser.username);
      this.logout();
      return null;
    }
    return this._currentUser;
  }

  setCurrentUser(_username) {
    const user = this.getUser(_username);
    if (user && this._currentUser?.id === user.id) {
      this._currentUser = { ...this._currentUser, ...user };
    }
  }

  async refreshOwnerConfig() {
    this.cache.ownerConfig = { ...DEFAULT_OWNER_CONFIG };
    await this._loadOwnerConfig();
    return this.cache.ownerConfig;
  }

  async refreshCurrentUser() {
    const { data: { session } } = await this.supabase.auth.getSession();
    if (!session?.user?.id) {
      this._currentUser = null;
      return null;
    }

    await this._loadProfile(session.user.id);
    await this._loadViewedScripts();
    this._startPresenceHeartbeat();
    return this._currentUser;
  }

  getAuthEmail() {
    return this._authEmail || '';
  }

  getAuthCreatedAt() {
    return this._authCreatedAt || '';
  }

  isPasswordRecovery() {
    return this._passwordRecovery;
  }

  clearPasswordRecoveryState() {
    this._passwordRecovery = false;
  }

  async resendSignupOTP(email) {
    const { error } = await this.supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: false
      }
    });

    if (error) return { error: error.message };
    return { success: true };
  }

  async logout() {
    console.log('[Database Auth] User logout initiated');
    await this.supabase.auth.signOut();
    this._currentUser = null;
    this._passwordRecovery = false;
    this.cache.viewedScripts = new Set();
    if (this._presenceTimer) {
      clearInterval(this._presenceTimer);
      this._presenceTimer = null;
    }
    if (this._syncTimer) {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
    }
    console.log('[Database Auth] User logged out successfully');
  }

  // --- Users ---
  getUsers() { return this.cache.users; }

  async saveUsers(users) {
    this.cache.users = users;
    if (this._currentUser) {
      const ownUser = users.find(u => u.id === this._currentUser.id);
      if (ownUser) {
        this._currentUser = { ...this._currentUser, ...ownUser };
        const result = await this._persistUser(this._currentUser);
        if (result?.error) {
          return result;
        }
        // Refresh the current user from the database to ensure persistence
        await this._loadProfile(this._currentUser.id);
      }
    }
    return { success: true };
  }

  getUser(username) {
    return this.cache.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  }

  getBannedUsers() { return this.cache.bannedUsers; }

  async saveBannedUsers(banned) {
    const { error: deleteError } = await this.supabase.from('banned_users').delete().neq('username', '');
    if (deleteError) {
      console.error('[Database] Banned users delete error:', deleteError);
      return { error: deleteError.message };
    }
    if (banned.length) {
      const { error: insertError } = await this.supabase.from('banned_users').insert(banned.map(b => ({
        username: b.username,
        reason: b.reason,
        banned_by: b.bannedBy,
        created_at: b.timestamp
      })));
      if (insertError) {
        console.error('[Database] Banned users insert error:', insertError);
        return { error: insertError.message };
      }
    }
    this.cache.bannedUsers = banned;
    return { success: true };
  }

  isBanned(username) {
    return this.cache.bannedUsers.some(u => u.username.toLowerCase() === username.toLowerCase());
  }

  getBanInfo(username) {
    return this.cache.bannedUsers.find(u => u.username.toLowerCase() === username.toLowerCase()) || null;
  }

  async banUser(username, actor, reason) {
    const banned = [...this.getBannedUsers()];
    if (!banned.some(u => u.username.toLowerCase() === username.toLowerCase())) {
      const entry = {
        username,
        reason: reason || 'No reason provided',
        bannedBy: actor,
        timestamp: new Date().toISOString()
      };
      banned.push(entry);
      const result = await this.saveBannedUsers(banned);
      if (result.error) return result;

      await this.logAction('Ban User', `Banned user ${username}: ${reason}`, actor);
      await this.addNotification(username, {
        type: 'ban',
        sender: actor,
        reason: reason || 'No reason provided',
        timestamp: entry.timestamp
      });
      return { success: true };
    }
    return { success: true };
  }

  async unbanUser(username, actor) {
    const banned = [...this.getBannedUsers()];
    const index = banned.findIndex(u => u.username.toLowerCase() === username.toLowerCase());
    if (index !== -1) {
      banned.splice(index, 1);
      const result = await this.saveBannedUsers(banned);
      if (result.error) return result;
      await this.logAction('Unban User', `Unbanned user ${username}`, actor);
      return { success: true };
    }
    return { success: true };
  }

  async updateUserRank(username, newRank, actor) {
    const users = this.getUsers();
    const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());
    if (user) {
      const oldRank = user.rank;
      user.rank = newRank;
      const { error } = await this.supabase.rpc('set_user_rank', {
        target_username: username,
        new_rank: newRank
      });
      if (error) {
        console.error('[Database] Rank update denied:', error);
        user.rank = oldRank;
        return false;
      }
      await this.logAction('Update Rank', `Changed ${username}'s rank from ${oldRank} to ${newRank}`, actor);
      return true;
    }
    return false;
  }

  async toggleUserVerification(username, actor) {
    const users = this.getUsers();
    const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());
    if (user) {
      const oldStatus = user.verified;
      user.verified = !user.verified;
      const { error } = await this.supabase.rpc('set_user_verified', {
        target_username: username,
        verified_value: user.verified
      });
      if (error) {
        console.error('[Database] Verification update denied:', error);
        user.verified = oldStatus;
        return false;
      }
      await this.logAction('Toggle Verification', `${user.verified ? 'Verified' : 'Unverified'} user ${username}`, actor);
      return user.verified;
    }
    return false;
  }

  // --- Scripts ---
  getScripts() { return this.cache.scripts; }

  async saveScripts(scripts) {
    // Only persist scripts that are new or changed
    const scriptsToPersist = scripts.filter(s => 
      !this.cache.scripts.some(cached => cached.id === s.id) ||
      JSON.stringify(s) !== JSON.stringify(this.cache.scripts.find(cached => cached.id === s.id))
    );
    
    if (scriptsToPersist.length === 0) {
      this.cache.scripts = scripts;
      return { success: true };
    }

    const results = await Promise.all(scriptsToPersist.map(s => this._persistScript(s)));
    const errors = results.filter(r => r.error);
    
    if (errors.length > 0) {
      console.error('[Database] Some scripts failed to persist:', errors);
      return { error: errors[0].error };
    }
    
    // Only update cache after successful persistence
    this.cache.scripts = scripts;
    return { success: true };
  }

  getScript(id) { return this.cache.scripts.find(s => s.id === id); }

  cacheRobloxThumbnail(scriptId, thumbnailUrl) {
    const script = this.getScript(scriptId);
    if (script && thumbnailUrl) {
      script.robloxThumbnailUrl = thumbnailUrl;
      this._persistScript(script);
      return thumbnailUrl;
    }
    return null;
  }

  hasUserViewedScript(scriptId, viewerKey) {
    if (!viewerKey) return false;
    return this.cache.viewedScripts.has(scriptId);
  }

  markScriptViewed(scriptId, viewerKey) {
    if (!viewerKey) return;
    this.cache.viewedScripts.add(scriptId);
    this.supabase.rpc('increment_script_view', {
      p_script_id: scriptId,
      p_viewer_key: viewerKey
    }).then(({ error }) => {
      if (error) console.error('[Database] View tracking denied:', error);
    });
  }

  async followUser(targetUsername) {
    const currentUser = this.getCurrentUser();
    if (!currentUser || currentUser.username === targetUsername) return { error: 'Unable to follow this user.' };

    const { data, error } = await this.supabase.rpc('toggle_follow', {
      target_username: targetUsername
    });

    if (error) return { error: error.message };

    await this._loadUsers();
    const updatedCurrent = this.getCurrentUser();
    this._currentUser = updatedCurrent ? { ...updatedCurrent } : this._currentUser;
    return { following: !!data };
  }

  incrementViews(id, viewerUsername = null) {
    const viewerKey = viewerUsername || 'guest:anonymous';
    if (this.hasUserViewedScript(id, viewerKey)) return false;

    const script = this.getScript(id);
    if (script) {
      script.views = (script.views || 0) + 1;
      this.markScriptViewed(id, viewerKey);
      return true;
    }
    return false;
  }

  getDeletedScripts() { return this.cache.deletedScripts; }

  async saveDeletedScripts(scripts) {
    const { error: deleteError } = await this.supabase.from('deleted_scripts').delete().neq('id', '');
    if (deleteError) {
      console.error('[Database] Deleted scripts delete error:', deleteError);
      return { error: deleteError.message };
    }
    if (scripts.length) {
      const { error: insertError } = await this.supabase.from('deleted_scripts').insert(scripts.map(s => ({
        id: s.id,
        data: { ...s, deletedAt: undefined, deletedBy: undefined, deleteReason: undefined },
        deleted_at: s.deletedAt,
        deleted_by: s.deletedBy,
        delete_reason: s.deleteReason
      })));
      if (insertError) {
        console.error('[Database] Deleted scripts insert error:', insertError);
        return { error: insertError.message };
      }
    }
    this.cache.deletedScripts = scripts;
    return { success: true };
  }

  async reinstateScript(id, actor) {
    const deleted = this.getDeletedScripts();
    const index = deleted.findIndex(s => s.id === id);
    if (index === -1) return false;

    const restored = { ...deleted[index] };
    delete restored.deletedAt;
    delete restored.deletedBy;
    delete restored.deleteReason;

    deleted.splice(index, 1);
    await this.saveDeletedScripts(deleted);

    const scripts = this.getScripts();
    if (!scripts.some(s => s.id === restored.id)) {
      // Directly persist the restored script to ensure it's saved
      const persistResult = await this._persistScript(restored);
      if (persistResult.error) {
        console.error('[Database] Failed to persist reinstated script:', persistResult.error);
        return false;
      }
      // Add to cache after successful persistence
      scripts.unshift(restored);
      this.cache.scripts = scripts;
    }

    await this.logAction('Reinstate Script', `Restored script "${restored.title}" by ${restored.uploader}`, actor);
    return true;
  }

  async likeScript(id, username) {
    const script = this.getScript(id);
    if (!script) return null;

    const { data, error } = await this.supabase.rpc('toggle_script_reaction', {
      p_script_id: id,
      p_reaction: 'like'
    });

    if (error) {
      console.error('[Database] Like update denied:', error);
      return { error: error.message };
    }

    if (data) {
      const updated = rowToScript(data);
      Object.assign(script, updated);
      
      // Check if it was a like (not an unlike) to send notification
      if (updated.likes.includes(username) && script.uploader !== username) {
        await this.addNotification(script.uploader, {
          type: 'like',
          sender: username,
          scriptId: id,
          scriptTitle: script.title,
          timestamp: new Date().toISOString()
        });
      }
    }
    return script;
  }

  async dislikeScript(id, username) {
    const script = this.getScript(id);
    if (!script) return null;

    const { data, error } = await this.supabase.rpc('toggle_script_reaction', {
      p_script_id: id,
      p_reaction: 'dislike'
    });

    if (error) {
      console.error('[Database] Dislike update denied:', error);
      return { error: error.message };
    }

    if (data) {
      const updated = rowToScript(data);
      Object.assign(script, updated);
      
      // Check if it was a dislike (not an undislike) to send notification
      if (updated.dislikes.includes(username) && script.uploader !== username) {
        await this.addNotification(script.uploader, {
          type: 'dislike',
          sender: username,
          scriptId: id,
          scriptTitle: script.title,
          timestamp: new Date().toISOString()
        });
      }
    }
    return script;
  }

  async favoriteScript(id, username) {
    const script = this.getScript(id);
    if (!script) return null;

    const { data, error } = await this.supabase.rpc('toggle_script_reaction', {
      p_script_id: id,
      p_reaction: 'favorite'
    });

    if (error) {
      console.error('[Database] Favorite update denied:', error);
      return { error: error.message };
    }

    if (data) {
      Object.assign(script, rowToScript(data));
    }
    return script;
  }

  async deleteScript(id, actor, options = {}) {
    const { reason = null, notifyUploader = false } = options;
    const script = this.getScript(id);
    if (!script) return false;

    const archiveEntry = {
      ...script,
      deletedAt: new Date().toISOString(),
      deletedBy: actor,
      deleteReason: reason || null
    };
    const deleted = this.getDeletedScripts();
    deleted.unshift(archiveEntry);
    await this.saveDeletedScripts(deleted);

    this.cache.scripts = this.cache.scripts.filter(s => s.id !== id);
    const { error: deleteError } = await this.supabase.from('scripts').delete().eq('id', id);
    if (deleteError) {
      console.error('[Database] Script delete error:', deleteError);
      return false;
    }

    const logDetail = reason ? ` - Reason: ${reason}` : '';
    await this.logAction('Delete Script', `Deleted script "${script.title}" by ${script.uploader}${logDetail}`, actor);

    this.cache.reports = this.cache.reports.filter(r => r.scriptId !== id);
    await this.supabase.from('reports').delete().eq('script_id', id);

    if (notifyUploader && script.uploader !== actor) {
      await this.addNotification(script.uploader, {
        type: 'script_deleted',
        sender: actor,
        scriptTitle: script.title,
        reason: reason || 'No reason provided',
        timestamp: new Date().toISOString()
      });
    }
    return true;
  }

  async updateScript(id, updates, actor) {
    const script = this.getScript(id);
    if (!script) return { error: 'Script not found' };

    const allowed = [
      'title', 'description', 'code', 'thumbnailUrl', 'robloxGameId', 'robloxThumbnailUrl',
      'supportedGames', 'keySystem', 'keyLink', 'scriptType', 'gameName', 'type',
      'verifiedScript', 'changelog'
    ];
    
    // Create a copy of the script with updates
    const updatedScript = { ...script };
    allowed.forEach(key => {
      if (updates[key] !== undefined) updatedScript[key] = updates[key];
    });
    updatedScript.editedAt = new Date().toISOString();
    updatedScript.editedBy = actor;
    
    // Persist to database first
    const result = await this._persistScript(updatedScript);
    if (result.error) {
      return { error: result.error };
    }
    
    // Only update cache after successful persistence
    allowed.forEach(key => {
      if (updates[key] !== undefined) script[key] = updates[key];
    });
    script.editedAt = updatedScript.editedAt;
    script.editedBy = updatedScript.editedBy;
    
    await this.logAction('Edit Script', `Edited script "${script.title}"`, actor);
    return { success: true, script };
  }

  // --- Comments ---
  getComments() { return this.cache.comments; }

  async saveComments(comments) {
    // Only persist comments that are new or changed
    const commentsToPersist = comments.filter(c => 
      !this.cache.comments.some(cached => cached.id === c.id) ||
      JSON.stringify(c) !== JSON.stringify(this.cache.comments.find(cached => cached.id === c.id))
    );
    
    if (commentsToPersist.length === 0) {
      this.cache.comments = comments;
      return { success: true };
    }

    const results = await Promise.all(commentsToPersist.map(c => this._persistComment(c)));
    const errors = results.filter(r => r.error);
    
    if (errors.length > 0) {
      console.error('[Database] Some comments failed to persist:', errors);
      return { error: errors[0].error };
    }
    
    // Only update cache after successful persistence
    this.cache.comments = comments;
    return { success: true };
  }

  getCommentsForScript(scriptId) {
    return this.cache.comments.filter(c => c.scriptId === scriptId);
  }

  async addComment(scriptId, username, content) {
    const newComment = {
      id: 'comm-' + Date.now(),
      scriptId,
      username,
      content,
      timestamp: new Date().toISOString(),
      likes: [],
      dislikes: [],
      replies: []
    };
    
    // Use insert instead of upsert to match RLS policies
    const { error } = await this.supabase.from('comments').insert(commentToRow(newComment));
    if (error) {
      console.error('[Database] Comment insert error:', error);
      const msg = error.message || error.details || error.hint || (typeof error === 'object' ? JSON.stringify(error) : String(error));
      return { error: msg };
    }

    this.cache.comments.push(newComment);

    const script = this.getScript(scriptId);
    if (script && script.uploader !== username) {
      await this.addNotification(script.uploader, {
        type: 'comment',
        sender: username,
        scriptId,
        scriptTitle: script.title,
        timestamp: new Date().toISOString()
      });
    }
    return newComment;
  }

  async addReply(scriptId, commentId, username, content) {
    const comment = this.cache.comments.find(c => c.id === commentId);
    if (!comment) return { error: 'Comment not found' };

    const reply = {
      id: 'rep-' + Date.now(),
      username,
      content,
      timestamp: new Date().toISOString(),
      likes: [],
      dislikes: []
    };
    
    const updatedReplies = [...(comment.replies || []), reply];
    const { error } = await this.supabase
      .from('comments')
      .update({ replies: updatedReplies })
      .eq('id', commentId);

    if (error) {
      console.error('[Database] Reply add error:', error);
      const msg = error.message || error.details || error.hint || (typeof error === 'object' ? JSON.stringify(error) : String(error));
      return { error: msg };
    }

    comment.replies = updatedReplies;

    if (comment.username !== username) {
      await this.addNotification(comment.username, {
        type: 'reply',
        sender: username,
        scriptId,
        commentContent: content,
        timestamp: new Date().toISOString()
      });
    }
    return reply;
  }

  async deleteComment(commentId, actor) {
    // 1. Try to find if it's a top-level comment
    let index = this.cache.comments.findIndex(c => c.id === commentId);
    if (index !== -1) {
      const removed = this.cache.comments[index];
      const { error } = await this.supabase.from('comments').delete().eq('id', commentId);
      if (error) {
        console.error('[Database] Comment delete error:', error);
        return false;
      }
      // Only remove from cache after successful DB delete
      this.cache.comments.splice(index, 1);
      await this.logAction('Delete Comment', `Deleted comment by ${removed.username}: "${removed.content.substring(0, 30)}..."`, actor);
      return true;
    }

    // 2. Try to find if it's a nested reply
    for (const c of this.cache.comments) {
      if (c.replies) {
        const rIndex = c.replies.findIndex(r => r.id === commentId);
        if (rIndex !== -1) {
          const removedReply = c.replies[rIndex];
          
          // Create a copy for the update to avoid mutating cache prematurely
          const updatedReplies = c.replies.filter(r => r.id !== commentId);
          const { error } = await this.supabase
            .from('comments')
            .update({ replies: updatedReplies })
            .eq('id', c.id);

          if (error) {
            console.error('[Database] Reply delete error (parent update failed):', error);
            return false;
          }

          // Update cache after successful DB update
          c.replies.splice(rIndex, 1);
          await this.logAction('Delete Reply', `Deleted reply by ${removedReply.username}: "${removedReply.content.substring(0, 30)}..."`, actor);
          return true;
        }
      }
    }
    return false;
  }

  // --- Reports ---
  getReports() { return this.cache.reports; }

  async saveReports(reports) {
    const { error: deleteError } = await this.supabase.from('reports').delete().neq('id', '');
    if (deleteError) {
      console.error('[Database] Reports delete error:', deleteError);
      return { error: deleteError.message };
    }
    if (reports.length) {
      const { error: insertError } = await this.supabase.from('reports').insert(reports.map(r => ({
        id: r.id,
        script_id: r.scriptId,
        script_title: r.scriptTitle,
        reported_by: r.reportedBy,
        reason: r.reason,
        status: r.status,
        created_at: r.timestamp
      })));
      if (insertError) {
        console.error('[Database] Reports insert error:', insertError);
        return { error: insertError.message };
      }
    }
    this.cache.reports = reports;
    return { success: true };
  }

  async addReport(scriptId, scriptTitle, reportedBy, reason) {
    const newReport = {
      id: 'rep-' + Date.now(),
      scriptId,
      scriptTitle,
      reportedBy,
      reason,
      timestamp: new Date().toISOString(),
      status: 'Pending'
    };
    this.cache.reports.push(newReport);
    await this.supabase.from('reports').insert({
      id: newReport.id,
      script_id: scriptId,
      script_title: scriptTitle,
      reported_by: reportedBy,
      reason,
      status: 'Pending',
      created_at: newReport.timestamp
    });
  }

  async resolveReport(reportId, status, actor) {
    const report = this.cache.reports.find(r => r.id === reportId);
    if (report) {
      report.status = status;
      const { error } = await this.supabase.from('reports').update({ status }).eq('id', reportId);
      if (error) {
        console.error('[Database] Report update error:', error);
        return false;
      }
      await this.logAction('Resolve Report', `Resolved report ${reportId} for script "${report.scriptTitle}" as ${status}`, actor);
      return true;
    }
    return false;
  }

  // --- Executors ---
  getExecutors() { return this.cache.executors; }

  // --- Notifications ---
  getNotifications(username) {
    return this.cache.notifications[username] || [];
  }

  async _loadNotifications(username) {
    const { data } = await this.supabase
      .from('notifications')
      .select(NOTIFICATION_COLUMNS)
      .eq('username', username)
      .order('created_at', { ascending: false });
    this.cache.notifications[username] = (data || []).map(n => ({
      id: n.id,
      type: n.type,
      sender: n.sender,
      scriptId: n.script_id,
      scriptTitle: n.script_title,
      commentContent: n.comment_content,
      reason: n.reason,
      read: n.read,
      timestamp: n.created_at
    }));
  }

  async addNotification(username, notification) {
    const entry = {
      id: 'notif-' + Date.now(),
      read: false,
      ...notification
    };
    
    const { error } = await this.supabase.from('notifications').insert({
      id: entry.id,
      username,
      type: entry.type,
      sender: entry.sender,
      script_id: entry.scriptId,
      script_title: entry.scriptTitle,
      comment_content: entry.commentContent,
      reason: entry.reason,
      read: false,
      created_at: entry.timestamp || new Date().toISOString()
    });

    if (error) {
      console.error('[Database] Notification insert error:', error);
      return { error: error.message };
    }

    if (!this.cache.notifications[username]) this.cache.notifications[username] = [];
    this.cache.notifications[username].unshift(entry);
    return { success: true };
  }

  markNotificationsRead(username) {
    const notifications = this.getNotifications(username);
    notifications.forEach(n => { n.read = true; });
    this.cache.notifications[username] = notifications;
    this.supabase.from('notifications').update({ read: true }).eq('username', username);
  }

  async refreshNotifications(username) {
    await this._loadNotifications(username);
  }

  async clearNotifications(username) {
    this.cache.notifications[username] = [];
    await this.supabase.from('notifications').delete().eq('username', username);
  }

  async updateAccount({ email, newPassword }) {
    const authUpdates = {};
    if (newPassword) authUpdates.password = newPassword;
    if (email) authUpdates.email = email;

    if (Object.keys(authUpdates).length) {
      const { error } = await this.supabase.auth.updateUser(authUpdates);
      if (error) return { error: error.message };
    }

    if (email) this._authEmail = email;
    return { ok: true };
  }

  // --- Owner Config ---
  getOwnerConfig() { return this.cache.ownerConfig; }

  async saveOwnerConfig(config) {
    const nextConfig = typeof structuredClone === 'function'
      ? structuredClone(config)
      : JSON.parse(JSON.stringify(config));
    const payload = { id: 'default', config: nextConfig };
    const { error } = await this.supabase
      .from('owner_config')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.error('[Database] Owner config persist error:', error);
      return { error: error.message };
    }

    this.cache.ownerConfig = nextConfig;
    await this.refreshOwnerConfig();
    return { ok: true };
  }

  async setMaintenanceMode(enabled) {
    const { error } = await this.supabase.rpc('set_maintenance_mode', { enabled });
    if (error) return { error: error.message };

    if (this.cache.ownerConfig.featureFlags) {
      this.cache.ownerConfig.featureFlags.maintenanceMode = enabled;
    }
    await this.refreshOwnerConfig();
    return { ok: true };
  }

  // --- Audit Logs ---
  getAuditLogs() { return this.cache.auditLogs; }

  async logAction(action, target, actor) {
    const entry = {
      id: 'log-' + Date.now(),
      action,
      target,
      actor,
      timestamp: new Date().toISOString()
    };
    this.cache.auditLogs.unshift(entry);
    if (this.cache.auditLogs.length > 100) this.cache.auditLogs.length = 100;
    try {
      const { error } = await this.supabase.from('audit_logs').insert({
        id: entry.id,
        action,
        target,
        actor,
        created_at: entry.timestamp
      });
      if (error) console.error('[Database] Audit log persist error:', error);
    } catch (err) {
      console.error('[Database] Audit log error (non-critical):', err);
    }
  }

  /**
   * Triggers a Discord log via Supabase Edge Function.
   * This keeps webhook URLs hidden from the frontend.
   */
  async triggerDiscordLog(type, data) {
    try {
      // We call the edge function via the standard Supabase client.
      const { error } = await this.supabase.functions.invoke('discord-logger', {
        body: { type, data }
      });
      if (error) console.warn('[Database] Discord log trigger failed:', error);
    } catch (err) {
      console.warn('[Database] Discord log trigger error:', err);
    }
  }
}

export const db = new Database();

import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { supabaseUrl, supabaseKey } from './config.js';
import { safeStorage } from '../storage.js';

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseKey);


function createMockBuilder(result) {
  const state = {
    result: result || { data: null, error: null },
    singular: false
  };

  const builder = {
    select() {
      return builder;
    },
    insert() { return builder; },
    update() { return builder; },
    upsert() { return builder; },
    delete() { return builder; },
    order() { return builder; },
    eq() { return builder; },
    ilike() { return builder; },
    neq() { return builder; },
    limit() { return builder; },
    single() {
      state.singular = true;
      return builder;
    },
    maybeSingle() {
      state.singular = true;
      return builder;
    },
    then(onFulfilled, onRejected) {
      const response = state.singular
        ? { data: null, error: null }
        : state.result;
      return Promise.resolve(response).then(onFulfilled, onRejected);
    }
  };

  return builder;
}

function createMockSupabaseClient() {
  const emptyResult = { data: [], error: null };

  return {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async getUser() {
        return { data: { user: null }, error: null };
      },
      async signUp() {
        return { data: { user: null, session: null }, error: { message: 'Supabase is not configured.' } };
      },
      async signInWithPassword() {
        return { data: { user: null, session: null }, error: { message: 'Supabase is not configured.' } };
      },
      async signInWithOtp() {
        return { data: null, error: { message: 'Supabase is not configured.' } };
      },
      async verifyOtp() {
        return { data: null, error: { message: 'Supabase is not configured.' } };
      },
      async resetPasswordForEmail() {
        return { data: null, error: { message: 'Supabase is not configured.' } };
      },
      async updateUser() {
        return { data: null, error: { message: 'Supabase is not configured.' } };
      },
      async signOut() {
        return { error: null };
      }
    },
    from() {
      return createMockBuilder(emptyResult);
    },
    rpc() {
      return Promise.resolve({ data: null, error: null });
    },
    channel() {
      return {
        on() { return this; },
        subscribe() { return { unsubscribe() {} }; }
      };
    }
  };
}

export const createClient = () => {
  if (!hasSupabaseConfig) {
    return createMockSupabaseClient();
  }

  return createSupabaseClient(supabaseUrl, supabaseKey, {
    auth: {
      storage: safeStorage,
      persistSession: true,
      detectSessionInUrl: true
    }
  });
};

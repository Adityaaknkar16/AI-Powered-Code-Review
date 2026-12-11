import { createSlice } from '@reduxjs/toolkit';

const initialToken = localStorage.getItem('token') || null;

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    token: initialToken,
    user: null,
    isAuthenticated: false,
    verifying: !!initialToken,
    loading: false,
    error: null,
  },
  reducers: {
    loginStart(state) {
      state.loading = true;
      state.error = null;
    },
    loginSuccess(state, action) {
      state.loading = false;
      state.verifying = false;
      state.token = action.payload.token;
      state.user = action.payload.user;
      state.isAuthenticated = true;
      state.error = null;
      localStorage.setItem('token', action.payload.token);
    },
    loginFailure(state, action) {
      state.loading = false;
      state.verifying = false;
      state.error = action.payload;
    },
    logout(state) {
      state.token = null;
      state.user = null;
      state.isAuthenticated = false;
      state.verifying = false;
      state.loading = false;
      state.error = null;
      localStorage.removeItem('token');
    },
    setUser(state, action) {
      state.user = action.payload;
      state.isAuthenticated = true;
      state.verifying = false;
    },
    finishVerify(state) {
      state.verifying = false;
    },
  },
});

export const {
  loginStart,
  loginSuccess,
  loginFailure,
  logout,
  setUser,
  finishVerify,
} = authSlice.actions;
export default authSlice.reducer;

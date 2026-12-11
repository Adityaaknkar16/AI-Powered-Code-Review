import { createSlice } from '@reduxjs/toolkit';
import { logout } from './authSlice';

const initialState = {
  history: [],
  currentReview: null,
  stats: null,
  loading: false,
  error: null,
};

const reviewSlice = createSlice({
  name: 'reviews',
  initialState,
  reducers: {
    fetchReviewsStart(state) {
      state.loading = true;
      state.error = null;
    },
    fetchReviewsSuccess(state, action) {
      state.loading = false;
      state.history = action.payload;
    },
    fetchReviewsFailure(state, action) {
      state.loading = false;
      state.error = action.payload;
    },
    fetchReviewDetailSuccess(state, action) {
      state.currentReview = action.payload;
    },
    fetchStatsSuccess(state, action) {
      state.stats = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(logout, () => initialState);
  },
});

export const {
  fetchReviewsStart,
  fetchReviewsSuccess,
  fetchReviewsFailure,
  fetchReviewDetailSuccess,
  fetchStatsSuccess,
} = reviewSlice.actions;
export default reviewSlice.reducer;

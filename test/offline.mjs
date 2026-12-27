import { end, mockAll } from './fixtures.mjs';

Date.now = () => end + 1234;
mockAll();

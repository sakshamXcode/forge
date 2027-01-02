// Mentor facade: the Admin chat and scheduled jobs talk to whichever backend is configured.
import { EventEmitter } from 'node:events';
import { loadConfig } from '../config.js';
import { mentor as ccMentor } from '../claude.js';
import { apiMentor } from './apimentor.js';

class MentorFacade extends EventEmitter {
  constructor() {
    super();
    ccMentor.on('event', (e) => this.emit('event', e));
    apiMentor.on('event', (e) => this.emit('event', e));
  }
  impl() { return loadConfig().ai.provider === 'anthropic-api' ? apiMentor : ccMentor; }
  get usage() { return this.impl().usage; }
  status() { return { provider: loadConfig().ai.provider, ...this.impl().status() }; }
  send(text, opts) { return this.impl().send(text, opts); }
  history(n) { return this.impl().history(n); }
  record(e) { return this.impl().record(e); }
  interrupt() { return this.impl().interrupt(); }
  release(reason) { return this.impl().release(reason); }
  kill() { ccMentor.kill(); apiMentor.kill(); }
}

export const mentor = new MentorFacade();

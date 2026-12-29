import assert from 'node:assert/strict';
import {bridgeSettingsOpen, openSettings, takePending, consumePending} from '../src/views/settings/open.ts';
import {SETTINGS_OPEN} from '../src/views/settings/model.ts';

const events = new EventTarget();
Object.defineProperty(globalThis, 'window', {value: events});
Object.defineProperty(globalThis, 'sessionStorage', {value: {setItem() {}}});
const app = {state: {tab:'home'}, setState(patch:{tab:string}) {Object.assign(this.state,patch)}};
const disconnect = bridgeSettingsOpen(app);
for(const [alias,expected] of [
  ['lab',{page:'capabilities',showLab:true}],
  ['bench',{page:'quality',sub:'bench'}],
  ['solvers',{page:'quality',sub:'solvers'}],
  ['general',{page:'general'}]
] as const){
  for(const direct of [true,false]){
    app.state.tab='home';
    const detail={skillId:'fixture'};
    if(direct)openSettings(app,alias,detail);
    else events.dispatchEvent(new CustomEvent(SETTINGS_OPEN,{detail:{page:alias,...detail}}));
    assert.equal(app.state.tab,'settings');
    const first = takePending();
    assert.deepEqual(takePending(),{...detail,...expected});
    assert.equal(takePending(),first);
    consumePending(first);
    assert.equal(takePending(),null);
    assert.deepEqual(detail,{skillId:'fixture'});
  }
}
disconnect?.();
console.log('Settings aliases retained on first open through both entry points');

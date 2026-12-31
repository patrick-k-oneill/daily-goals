import { NativeModule, requireOptionalNativeModule } from 'expo';

export type PageCommand = 'newGoal' | 'today' | 'previousDay' | 'nextDay';

export type PageMenuEvents = {
  command: (event: { command: PageCommand }) => void;
};

export declare class PageMenuModule extends NativeModule<PageMenuEvents> {
  isSupported(): boolean;
  setCanTurnForward(canTurnForward: boolean): void;
}

export default requireOptionalNativeModule<PageMenuModule>('PageMenu');

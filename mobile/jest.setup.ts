// The phone's own features, replaced by test-support/phone.ts. Anything that reaches for the network fails the test.
jest.mock("expo-crypto", () => jest.requireActual("./test-support/phone").crypto);
jest.mock("expo-secure-store", () => jest.requireActual("./test-support/phone").secureStore);
jest.mock("expo-file-system", () => jest.requireActual("./test-support/phone").fileSystem);
jest.mock("expo-local-authentication", () => jest.requireActual("./test-support/phone").localAuthentication);
jest.mock("expo-notifications", () => jest.requireActual("./test-support/phone").notifications);
jest.mock("./modules/circle-care-phone/src", () => jest.requireActual("./test-support/phone").circleCarePhone);
jest.mock("react-native-reanimated", () => jest.requireActual("./test-support/reanimated"));

const refuse = (what: string) => () => { throw new Error(`The app tried to use the network: ${what}`); };
Object.assign(globalThis, { fetch: refuse("fetch"), XMLHttpRequest: refuse("XMLHttpRequest"), WebSocket: refuse("WebSocket") });

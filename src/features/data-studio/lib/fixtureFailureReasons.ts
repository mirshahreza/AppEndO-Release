import { evaluateApiCallFixture, type ApiCallFixture } from '../../../shared/lib/apiCallFixtureMatch';
import type { DialogMessage } from './dialogMessage';

/** Why a response differs from the expected result. The comparison itself stays in `evaluateApiCallFixture`. */
export const describeFixtureFailure = (
  output: Record<string, unknown> | null,
  fixture: ApiCallFixture,
): DialogMessage[] => {
  if (evaluateApiCallFixture(output, fixture).state !== 'fail') {
    return [];
  }
  if (!output) {
    return [{ key: 'dataStudio.dataApi.test.reason.noResponse' }];
  }

  // These three describe the call itself, so the comparison leaves them out of the body.
  const { _httpStatus, status, statusText: _statusText, ...actualBody } = output;
  const messages: DialogMessage[] = [];
  const { expectedStatus } = fixture;
  if (evaluateApiCallFixture(output, { expectedStatus }).state === 'fail') {
    const expected = String(expectedStatus);
    const actual = [_httpStatus, status].find((value) => typeof value === 'number');
    messages.push(actual === undefined
      ? { key: 'dataStudio.dataApi.test.reason.statusMissing', params: { expected } }
      : { key: 'dataStudio.dataApi.test.reason.status', params: { actual: String(actual), expected } });
  }

  const bodyText = fixture.expectedBodyJson?.trim();
  if (!bodyText) {
    return messages;
  }
  let expectedBody: unknown;
  try {
    expectedBody = JSON.parse(bodyText);
  } catch {
    return [...messages, { key: 'dataStudio.dataApi.test.reason.invalidJson' }];
  }
  if (!expectedBody || typeof expectedBody !== 'object' || Array.isArray(expectedBody)) {
    return [...messages, { key: 'dataStudio.dataApi.test.reason.notObject' }];
  }

  for (const [name, value] of Object.entries(expectedBody)) {
    const expectedBodyJson = JSON.stringify({ [name]: value });
    if (evaluateApiCallFixture(output, { expectedBodyJson }).state !== 'fail') {
      continue;
    }
    const expected = JSON.stringify(value);
    const actual = actualBody[name];
    messages.push(actual === undefined
      ? { key: 'dataStudio.dataApi.test.reason.valueMissing', params: { name, expected } }
      : { key: 'dataStudio.dataApi.test.reason.value', params: { name, expected, actual: JSON.stringify(actual) } });
  }
  return messages;
};

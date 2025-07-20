/**
 * Basic test to verify Jest setup is working
 */

describe('Test Setup', () => {
  test('should run basic test', () => {
    expect(1 + 1).toBe(2);
  });

  test('should have access to DOM environment', () => {
    expect(typeof window).toBe('object');
    expect(typeof document).toBe('object');
  });
});
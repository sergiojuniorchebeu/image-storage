import 'package:cloudbase_example/app_state.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('the bundled .env configures the app without any flag', () async {
    SharedPreferences.setMockInitialValues({});
    final state = AppState();
    await state.load();
    expect(state.configured, isTrue);
    expect(state.projectKey, startsWith('pk_live_'));
  });
}

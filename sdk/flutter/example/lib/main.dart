import 'package:flutter/material.dart';

import 'app_state.dart';
import 'screens/account_screen.dart';
import 'screens/welcome_screen.dart';
import 'widgets/common.dart';

/// Demo app for the Cloudbase SDK: a real sign-up / sign-in journey against your
/// own Cloudbase server, with developer tools (settings, API log) in the app bar.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState();
  await state.load();

  runApp(AppScope(state: state, child: const CloudbaseExampleApp()));
}

class CloudbaseExampleApp extends StatelessWidget {
  const CloudbaseExampleApp({super.key});

  @override
  Widget build(BuildContext context) {
    ThemeData theme(Brightness brightness) => ThemeData(
          colorSchemeSeed: const Color(0xFF2563EB),
          brightness: brightness,
          cardTheme: const CardThemeData(elevation: 0),
          inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder()),
        );

    return MaterialApp(
      title: 'Cloudbase · démo',
      debugShowCheckedModeBanner: false,
      theme: theme(Brightness.light),
      darkTheme: theme(Brightness.dark),
      home: const _Root(),
    );
  }
}

/// Account screen while a session is open, welcome screen otherwise.
class _Root extends StatelessWidget {
  const _Root();

  @override
  Widget build(BuildContext context) =>
      AppScope.of(context).session != null ? const AccountScreen() : const WelcomeScreen();
}

const config = {
  appId: 'app.ironcrew.tracker',
  appName: 'IronCrew',
  webDir: 'dist',
  backgroundColor: '#0A0A0F',
  android: {
    allowMixedContent: false,
    captureInput: true,
    backgroundColor: '#0A0A0F',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#0A0A0F',
      showSpinner: false,
      androidSplashResourceName: 'splash',
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0A0A0F',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_ironcrew',
      iconColor: '#00E5A0',
    },
  },
};

export default config;

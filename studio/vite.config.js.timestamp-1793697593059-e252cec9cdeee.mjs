// vite.config.js
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "file:///D:/E/Rajesh/MobileTeam/AppStudio/studio/node_modules/vite/dist/node/index.js";
import react from "file:///D:/E/Rajesh/MobileTeam/AppStudio/studio/node_modules/@vitejs/plugin-react/dist/index.js";
var __vite_injected_original_import_meta_url = "file:///D:/E/Rajesh/MobileTeam/AppStudio/studio/vite.config.js";
var here = path.dirname(fileURLToPath(__vite_injected_original_import_meta_url));
var API_TARGET = process.env.STUDIO_API_TARGET || "http://localhost:4000";
var studioIcons = {
  name: "rnlcs-studio-icons",
  enforce: "pre",
  resolveId(source, importer) {
    if (source === "../services/icons" && importer && /\/generator\/app-template\/components\//.test(importer.replace(/\\/g, "/").split("?")[0])) {
      return path.resolve(here, "src/features/screenDesigner/canvas/studioIcons.js");
    }
    return null;
  }
};
var vite_config_default = defineConfig({
  plugins: [studioIcons, react()],
  // Expo's API client is reused in the browser preview. Vite replaces only these
  // compile-time Expo environment references; do not expose Node process or secrets.
  define: {
    "process.env.EXPO_PUBLIC_APP_ENV": JSON.stringify("development"),
    "process.env.EXPO_PUBLIC_API_BASE_URL": JSON.stringify(""),
    "process.env.EXPO_PUBLIC_GATEWAY_BASE_URL": JSON.stringify("")
  },
  resolve: {
    alias: [
      // Use DOM SVG primitives in the Studio preview; keep native SVG in generated Expo apps.
      { find: /^react-native-svg$/, replacement: path.resolve(here, "src/shared/stubs/reactNativeSvgWeb.jsx") },
      { find: /^react-native$/, replacement: "react-native-web" },
      // react-native-svg's web build asks for React Native's asset registry; react-native-web provides the same API.
      { find: "@react-native/assets-registry/registry", replacement: "react-native-web/dist/modules/AssetRegistry" },
      // App Theme (Increment 79): app components import '../theme/theme'; in the Studio it follows the viewed project.
      { find: /^\.\.\/theme\/theme$/, replacement: path.resolve(here, "src/shared/stubs/previewTheme.js") },
      { find: "@app-template/theme/theme", replacement: path.resolve(here, "src/shared/stubs/previewTheme.js") },
      { find: "@app-template", replacement: path.resolve(here, "../generator/app-template") },
      // The app's API client reads app.json through expo-constants; inside the Studio it has no config.
      { find: /^expo-constants$/, replacement: path.resolve(here, "src/shared/stubs/expoConstants.js") },
      { find: /^expo-secure-store$/, replacement: path.resolve(here, "src/shared/stubs/expoSecureStore.js") },
      { find: "@catalog", replacement: path.resolve(here, "../generator/src/catalog") }
    ],
    // Files outside /studio (app-template) must use the Studio's single copy of these packages.
    dedupe: ["react", "react-dom", "react-native-web"],
    extensions: [".web.js", ".web.jsx", ".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json"]
  },
  optimizeDeps: { include: ["react-native-web"], exclude: ["react-native-svg"] },
  server: {
    port: 5173,
    fs: { allow: [path.resolve(here, "..")] },
    proxy: { "/api": { target: API_TARGET, changeOrigin: true } }
  },
  preview: {
    port: 4173,
    proxy: { "/api": { target: API_TARGET, changeOrigin: true } }
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.js"],
    // *.node.test.js files use Node's own test runner (node --test), not Vitest.
    exclude: ["src/**/*.node.test.js", "node_modules/**"]
  }
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcuanMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCJEOlxcXFxFXFxcXFJhamVzaFxcXFxNb2JpbGVUZWFtXFxcXEFwcFN0dWRpb1xcXFxzdHVkaW9cIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIkQ6XFxcXEVcXFxcUmFqZXNoXFxcXE1vYmlsZVRlYW1cXFxcQXBwU3R1ZGlvXFxcXHN0dWRpb1xcXFx2aXRlLmNvbmZpZy5qc1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vRDovRS9SYWplc2gvTW9iaWxlVGVhbS9BcHBTdHVkaW8vc3R1ZGlvL3ZpdGUuY29uZmlnLmpzXCI7aW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJztcbmltcG9ydCB7IGZpbGVVUkxUb1BhdGggfSBmcm9tICdub2RlOnVybCc7XG5pbXBvcnQgeyBkZWZpbmVDb25maWcgfSBmcm9tICd2aXRlJztcbmltcG9ydCByZWFjdCBmcm9tICdAdml0ZWpzL3BsdWdpbi1yZWFjdCc7XG5cbmNvbnN0IGhlcmUgPSBwYXRoLmRpcm5hbWUoZmlsZVVSTFRvUGF0aChpbXBvcnQubWV0YS51cmwpKTtcbmNvbnN0IEFQSV9UQVJHRVQgPSBwcm9jZXNzLmVudi5TVFVESU9fQVBJX1RBUkdFVCB8fCAnaHR0cDovL2xvY2FsaG9zdDo0MDAwJztcblxuLyoqXG4gKiBUaGUgU3R1ZGlvIGNhbnZhcyByZW5kZXJzIHRoZSBTQU1FIFJlYWN0IE5hdGl2ZSBjb21wb25lbnQgc291cmNlIHRoYXQgc2hpcHMgaW4gZ2VuZXJhdGVkIGFwcHNcbiAqIChnZW5lcmF0b3IvYXBwLXRlbXBsYXRlKSwgdGhyb3VnaCByZWFjdC1uYXRpdmUtd2ViLiBUaGUgY29tcG9uZW50IGNhdGFsb2cgaXMgc2hhcmVkIHRoZSBzYW1lIHdheS5cbiAqL1xuLyoqXG4gKiBHZW5lcmF0ZWQgYXBwcyBnZXQgYSBwZXItcHJvamVjdCBzZXJ2aWNlcy9pY29ucy5qcyAob25seSB0aGUgaWNvbnMgdGhleSB1c2UpLiBJbiB0aGUgU3R1ZGlvLCB0aGUgc2hhcmVkXG4gKiBjb21wb25lbnRzJyBgLi4vc2VydmljZXMvaWNvbnNgIGltcG9ydCByZXNvbHZlcyB0byB0aGUgZnVsbCBCb290c3RyYXAgSWNvbnMgc2V0IGluc3RlYWQuXG4gKi9cbmNvbnN0IHN0dWRpb0ljb25zID0ge1xuICBuYW1lOiAncm5sY3Mtc3R1ZGlvLWljb25zJyxcbiAgZW5mb3JjZTogJ3ByZScsXG4gIHJlc29sdmVJZChzb3VyY2UsIGltcG9ydGVyKSB7XG4gICAgaWYgKHNvdXJjZSA9PT0gJy4uL3NlcnZpY2VzL2ljb25zJyAmJiBpbXBvcnRlciAmJiAvXFwvZ2VuZXJhdG9yXFwvYXBwLXRlbXBsYXRlXFwvY29tcG9uZW50c1xcLy8udGVzdChpbXBvcnRlci5yZXBsYWNlKC9cXFxcL2csICcvJykuc3BsaXQoJz8nKVswXSkpIHtcbiAgICAgIHJldHVybiBwYXRoLnJlc29sdmUoaGVyZSwgJ3NyYy9mZWF0dXJlcy9zY3JlZW5EZXNpZ25lci9jYW52YXMvc3R1ZGlvSWNvbnMuanMnKTtcbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH0sXG59O1xuXG5leHBvcnQgZGVmYXVsdCBkZWZpbmVDb25maWcoe1xuICBwbHVnaW5zOiBbc3R1ZGlvSWNvbnMsIHJlYWN0KCldLFxuICAvLyBFeHBvJ3MgQVBJIGNsaWVudCBpcyByZXVzZWQgaW4gdGhlIGJyb3dzZXIgcHJldmlldy4gVml0ZSByZXBsYWNlcyBvbmx5IHRoZXNlXG4gIC8vIGNvbXBpbGUtdGltZSBFeHBvIGVudmlyb25tZW50IHJlZmVyZW5jZXM7IGRvIG5vdCBleHBvc2UgTm9kZSBwcm9jZXNzIG9yIHNlY3JldHMuXG4gIGRlZmluZToge1xuICAgICdwcm9jZXNzLmVudi5FWFBPX1BVQkxJQ19BUFBfRU5WJzogSlNPTi5zdHJpbmdpZnkoJ2RldmVsb3BtZW50JyksXG4gICAgJ3Byb2Nlc3MuZW52LkVYUE9fUFVCTElDX0FQSV9CQVNFX1VSTCc6IEpTT04uc3RyaW5naWZ5KCcnKSxcbiAgICAncHJvY2Vzcy5lbnYuRVhQT19QVUJMSUNfR0FURVdBWV9CQVNFX1VSTCc6IEpTT04uc3RyaW5naWZ5KCcnKSxcbiAgfSxcbiAgcmVzb2x2ZToge1xuICAgIGFsaWFzOiBbXG4gICAgICAvLyBVc2UgRE9NIFNWRyBwcmltaXRpdmVzIGluIHRoZSBTdHVkaW8gcHJldmlldzsga2VlcCBuYXRpdmUgU1ZHIGluIGdlbmVyYXRlZCBFeHBvIGFwcHMuXG4gICAgICB7IGZpbmQ6IC9ecmVhY3QtbmF0aXZlLXN2ZyQvLCByZXBsYWNlbWVudDogcGF0aC5yZXNvbHZlKGhlcmUsICdzcmMvc2hhcmVkL3N0dWJzL3JlYWN0TmF0aXZlU3ZnV2ViLmpzeCcpIH0sXG4gICAgICB7IGZpbmQ6IC9ecmVhY3QtbmF0aXZlJC8sIHJlcGxhY2VtZW50OiAncmVhY3QtbmF0aXZlLXdlYicgfSxcbiAgICAgIC8vIHJlYWN0LW5hdGl2ZS1zdmcncyB3ZWIgYnVpbGQgYXNrcyBmb3IgUmVhY3QgTmF0aXZlJ3MgYXNzZXQgcmVnaXN0cnk7IHJlYWN0LW5hdGl2ZS13ZWIgcHJvdmlkZXMgdGhlIHNhbWUgQVBJLlxuICAgICAgeyBmaW5kOiAnQHJlYWN0LW5hdGl2ZS9hc3NldHMtcmVnaXN0cnkvcmVnaXN0cnknLCByZXBsYWNlbWVudDogJ3JlYWN0LW5hdGl2ZS13ZWIvZGlzdC9tb2R1bGVzL0Fzc2V0UmVnaXN0cnknIH0sXG4gICAgICAvLyBBcHAgVGhlbWUgKEluY3JlbWVudCA3OSk6IGFwcCBjb21wb25lbnRzIGltcG9ydCAnLi4vdGhlbWUvdGhlbWUnOyBpbiB0aGUgU3R1ZGlvIGl0IGZvbGxvd3MgdGhlIHZpZXdlZCBwcm9qZWN0LlxuICAgICAgeyBmaW5kOiAvXlxcLlxcLlxcL3RoZW1lXFwvdGhlbWUkLywgcmVwbGFjZW1lbnQ6IHBhdGgucmVzb2x2ZShoZXJlLCAnc3JjL3NoYXJlZC9zdHVicy9wcmV2aWV3VGhlbWUuanMnKSB9LFxuICAgICAgeyBmaW5kOiAnQGFwcC10ZW1wbGF0ZS90aGVtZS90aGVtZScsIHJlcGxhY2VtZW50OiBwYXRoLnJlc29sdmUoaGVyZSwgJ3NyYy9zaGFyZWQvc3R1YnMvcHJldmlld1RoZW1lLmpzJykgfSxcbiAgICAgIHsgZmluZDogJ0BhcHAtdGVtcGxhdGUnLCByZXBsYWNlbWVudDogcGF0aC5yZXNvbHZlKGhlcmUsICcuLi9nZW5lcmF0b3IvYXBwLXRlbXBsYXRlJykgfSxcbiAgICAgIC8vIFRoZSBhcHAncyBBUEkgY2xpZW50IHJlYWRzIGFwcC5qc29uIHRocm91Z2ggZXhwby1jb25zdGFudHM7IGluc2lkZSB0aGUgU3R1ZGlvIGl0IGhhcyBubyBjb25maWcuXG4gICAgICB7IGZpbmQ6IC9eZXhwby1jb25zdGFudHMkLywgcmVwbGFjZW1lbnQ6IHBhdGgucmVzb2x2ZShoZXJlLCAnc3JjL3NoYXJlZC9zdHVicy9leHBvQ29uc3RhbnRzLmpzJykgfSxcbiAgICAgIHsgZmluZDogL15leHBvLXNlY3VyZS1zdG9yZSQvLCByZXBsYWNlbWVudDogcGF0aC5yZXNvbHZlKGhlcmUsICdzcmMvc2hhcmVkL3N0dWJzL2V4cG9TZWN1cmVTdG9yZS5qcycpIH0sXG4gICAgICB7IGZpbmQ6ICdAY2F0YWxvZycsIHJlcGxhY2VtZW50OiBwYXRoLnJlc29sdmUoaGVyZSwgJy4uL2dlbmVyYXRvci9zcmMvY2F0YWxvZycpIH0sXG4gICAgXSxcbiAgICAvLyBGaWxlcyBvdXRzaWRlIC9zdHVkaW8gKGFwcC10ZW1wbGF0ZSkgbXVzdCB1c2UgdGhlIFN0dWRpbydzIHNpbmdsZSBjb3B5IG9mIHRoZXNlIHBhY2thZ2VzLlxuICAgIGRlZHVwZTogWydyZWFjdCcsICdyZWFjdC1kb20nLCAncmVhY3QtbmF0aXZlLXdlYiddLFxuICAgIGV4dGVuc2lvbnM6IFsnLndlYi5qcycsICcud2ViLmpzeCcsICcubWpzJywgJy5qcycsICcubXRzJywgJy50cycsICcuanN4JywgJy50c3gnLCAnLmpzb24nXSxcbiAgfSxcbiAgb3B0aW1pemVEZXBzOiB7IGluY2x1ZGU6IFsncmVhY3QtbmF0aXZlLXdlYiddLCBleGNsdWRlOiBbJ3JlYWN0LW5hdGl2ZS1zdmcnXSB9LFxuICBzZXJ2ZXI6IHtcbiAgICBwb3J0OiA1MTczLFxuICAgIGZzOiB7IGFsbG93OiBbcGF0aC5yZXNvbHZlKGhlcmUsICcuLicpXSB9LFxuICAgIHByb3h5OiB7ICcvYXBpJzogeyB0YXJnZXQ6IEFQSV9UQVJHRVQsIGNoYW5nZU9yaWdpbjogdHJ1ZSB9IH0sXG4gIH0sXG4gIHByZXZpZXc6IHtcbiAgICBwb3J0OiA0MTczLFxuICAgIHByb3h5OiB7ICcvYXBpJzogeyB0YXJnZXQ6IEFQSV9UQVJHRVQsIGNoYW5nZU9yaWdpbjogdHJ1ZSB9IH0sXG4gIH0sXG4gIHRlc3Q6IHtcbiAgICBlbnZpcm9ubWVudDogJ25vZGUnLFxuICAgIGluY2x1ZGU6IFsnc3JjLyoqLyoudGVzdC5qcyddLFxuICAgIC8vICoubm9kZS50ZXN0LmpzIGZpbGVzIHVzZSBOb2RlJ3Mgb3duIHRlc3QgcnVubmVyIChub2RlIC0tdGVzdCksIG5vdCBWaXRlc3QuXG4gICAgZXhjbHVkZTogWydzcmMvKiovKi5ub2RlLnRlc3QuanMnLCAnbm9kZV9tb2R1bGVzLyoqJ10sXG4gIH0sXG59KTtcbiJdLAogICJtYXBwaW5ncyI6ICI7QUFBbVQsT0FBTyxVQUFVO0FBQ3BVLFNBQVMscUJBQXFCO0FBQzlCLFNBQVMsb0JBQW9CO0FBQzdCLE9BQU8sV0FBVztBQUgrSyxJQUFNLDJDQUEyQztBQUtsUCxJQUFNLE9BQU8sS0FBSyxRQUFRLGNBQWMsd0NBQWUsQ0FBQztBQUN4RCxJQUFNLGFBQWEsUUFBUSxJQUFJLHFCQUFxQjtBQVVwRCxJQUFNLGNBQWM7QUFBQSxFQUNsQixNQUFNO0FBQUEsRUFDTixTQUFTO0FBQUEsRUFDVCxVQUFVLFFBQVEsVUFBVTtBQUMxQixRQUFJLFdBQVcsdUJBQXVCLFlBQVksMENBQTBDLEtBQUssU0FBUyxRQUFRLE9BQU8sR0FBRyxFQUFFLE1BQU0sR0FBRyxFQUFFLENBQUMsQ0FBQyxHQUFHO0FBQzVJLGFBQU8sS0FBSyxRQUFRLE1BQU0sbURBQW1EO0FBQUEsSUFDL0U7QUFDQSxXQUFPO0FBQUEsRUFDVDtBQUNGO0FBRUEsSUFBTyxzQkFBUSxhQUFhO0FBQUEsRUFDMUIsU0FBUyxDQUFDLGFBQWEsTUFBTSxDQUFDO0FBQUE7QUFBQTtBQUFBLEVBRzlCLFFBQVE7QUFBQSxJQUNOLG1DQUFtQyxLQUFLLFVBQVUsYUFBYTtBQUFBLElBQy9ELHdDQUF3QyxLQUFLLFVBQVUsRUFBRTtBQUFBLElBQ3pELDRDQUE0QyxLQUFLLFVBQVUsRUFBRTtBQUFBLEVBQy9EO0FBQUEsRUFDQSxTQUFTO0FBQUEsSUFDUCxPQUFPO0FBQUE7QUFBQSxNQUVMLEVBQUUsTUFBTSxzQkFBc0IsYUFBYSxLQUFLLFFBQVEsTUFBTSx3Q0FBd0MsRUFBRTtBQUFBLE1BQ3hHLEVBQUUsTUFBTSxrQkFBa0IsYUFBYSxtQkFBbUI7QUFBQTtBQUFBLE1BRTFELEVBQUUsTUFBTSwwQ0FBMEMsYUFBYSw4Q0FBOEM7QUFBQTtBQUFBLE1BRTdHLEVBQUUsTUFBTSx3QkFBd0IsYUFBYSxLQUFLLFFBQVEsTUFBTSxrQ0FBa0MsRUFBRTtBQUFBLE1BQ3BHLEVBQUUsTUFBTSw2QkFBNkIsYUFBYSxLQUFLLFFBQVEsTUFBTSxrQ0FBa0MsRUFBRTtBQUFBLE1BQ3pHLEVBQUUsTUFBTSxpQkFBaUIsYUFBYSxLQUFLLFFBQVEsTUFBTSwyQkFBMkIsRUFBRTtBQUFBO0FBQUEsTUFFdEYsRUFBRSxNQUFNLG9CQUFvQixhQUFhLEtBQUssUUFBUSxNQUFNLG1DQUFtQyxFQUFFO0FBQUEsTUFDakcsRUFBRSxNQUFNLHVCQUF1QixhQUFhLEtBQUssUUFBUSxNQUFNLHFDQUFxQyxFQUFFO0FBQUEsTUFDdEcsRUFBRSxNQUFNLFlBQVksYUFBYSxLQUFLLFFBQVEsTUFBTSwwQkFBMEIsRUFBRTtBQUFBLElBQ2xGO0FBQUE7QUFBQSxJQUVBLFFBQVEsQ0FBQyxTQUFTLGFBQWEsa0JBQWtCO0FBQUEsSUFDakQsWUFBWSxDQUFDLFdBQVcsWUFBWSxRQUFRLE9BQU8sUUFBUSxPQUFPLFFBQVEsUUFBUSxPQUFPO0FBQUEsRUFDM0Y7QUFBQSxFQUNBLGNBQWMsRUFBRSxTQUFTLENBQUMsa0JBQWtCLEdBQUcsU0FBUyxDQUFDLGtCQUFrQixFQUFFO0FBQUEsRUFDN0UsUUFBUTtBQUFBLElBQ04sTUFBTTtBQUFBLElBQ04sSUFBSSxFQUFFLE9BQU8sQ0FBQyxLQUFLLFFBQVEsTUFBTSxJQUFJLENBQUMsRUFBRTtBQUFBLElBQ3hDLE9BQU8sRUFBRSxRQUFRLEVBQUUsUUFBUSxZQUFZLGNBQWMsS0FBSyxFQUFFO0FBQUEsRUFDOUQ7QUFBQSxFQUNBLFNBQVM7QUFBQSxJQUNQLE1BQU07QUFBQSxJQUNOLE9BQU8sRUFBRSxRQUFRLEVBQUUsUUFBUSxZQUFZLGNBQWMsS0FBSyxFQUFFO0FBQUEsRUFDOUQ7QUFBQSxFQUNBLE1BQU07QUFBQSxJQUNKLGFBQWE7QUFBQSxJQUNiLFNBQVMsQ0FBQyxrQkFBa0I7QUFBQTtBQUFBLElBRTVCLFNBQVMsQ0FBQyx5QkFBeUIsaUJBQWlCO0FBQUEsRUFDdEQ7QUFDRixDQUFDOyIsCiAgIm5hbWVzIjogW10KfQo=

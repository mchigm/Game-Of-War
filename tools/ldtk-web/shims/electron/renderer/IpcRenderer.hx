package electron.renderer;
class IpcRenderer {
	// invoke() is fire-and-forget / .then()-chained; return a settled promise.
	public static function invoke(name:String, ?a:Dynamic, ?b:Dynamic, ?c:Dynamic):Dynamic {
		return js.Promise.resolve(null);
	}
	// sendSync() is synchronous and channel-typed: return a sane browser default.
	public static function sendSync(name:String, ?a:Dynamic, ?b:Dynamic, ?c:Dynamic):Dynamic {
		return switch name {
			case "getRawArgs": (["ldtk","sample.ldtk"] : Array<String>);
			case "getScreenWidth": 1280.0;
			case "getScreenHeight": 800.0;
			case "getPixelRatio", "getZoom": 1.0;
			case "isFullScreen", "isDevToolsOpened", "locate": false;
			case "isThrottlingEnabled": true;
			case "getAppResourceDir": "./"; case "getExeDir": "/browser"; case "getLogDir": "";
			case "getUserDataDir": "/ldtk-settings";
			case _: null;
		}
	}
	public static function on(name:String, cb:Dynamic):Void {}
}

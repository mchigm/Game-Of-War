package electron.main;
@:native("window.__ldtkElectronApp")
extern class App {
	static function getPath(name:String):String;
	static function getAppPath():String;
	static function exit(?code:Int):Void;
	static function quit():Void;
	static function whenReady():Dynamic;
	static function on(event:String, cb:Dynamic):Void;
}

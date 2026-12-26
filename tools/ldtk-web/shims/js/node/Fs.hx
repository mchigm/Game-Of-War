package js.node;
class Fs {
	public static inline var R_OK = 4;
	public static inline var W_OK = 2;
	public static inline var X_OK = 1;
	public static function existsSync(path:String):Bool return false;
	public static function statSync(path:String):js.node.fs.Stats return new js.node.fs.Stats();
	public static function lstatSync(path:String):js.node.fs.Stats return new js.node.fs.Stats();
	public static function renameSync(oldPath:String, newPath:String):Void {}
	public static function unlinkSync(path:String):Void {}
	public static function readFileSync(path:String):Buffer return new Buffer(haxe.io.Bytes.alloc(0));
	public static function writeFileSync(path:String, data:Dynamic):Void {}
	public static function appendFileSync(path:String, data:Dynamic):Void {}
	public static function mkdirSync(path:String):Void {}
	public static function copyFileSync(from:String, to:String):Void {}
	public static function rmdirSync(path:String, ?opts:Dynamic):Void {}
	public static function readdirSync(path:String):Array<String> return [];
	public static function accessSync(path:String, ?mode:Int):Void {}
	public static function watch(path:String, cb:Dynamic):js.node.fs.FSWatcher return new js.node.fs.FSWatcher();
}

package js.node;
import haxe.io.Bytes;

class Fs {
	public static inline var R_OK = 4;
	public static inline var W_OK = 2;
	public static inline var X_OK = 1;

	// Browser fs: read files from the server via synchronous XHR (the renderer's
	// NodeTools uses readFileSync/existsSync synchronously on the boot path).
	static function xhr(url:String, ?head:Bool):js.html.XMLHttpRequest {
		var x = new js.html.XMLHttpRequest();
		x.open(head ? "HEAD" : "GET", url, false);
		try x.send() catch(e:Dynamic) {}
		return x;
	}

	public static function existsSync(path:String):Bool {
		#if js
		if (path == null) return false;
		var x = xhr(path, true);
		return x.status >= 200 && x.status < 400;
		#else return false; #end
	}

	public static function readFileSync(path:String):Buffer {
		#if js
		var x = new js.html.XMLHttpRequest();
		x.open("GET", path, false);
		x.responseType = js.html.XMLHttpRequestResponseType.ARRAYBUFFER;
		try x.send() catch(e:Dynamic) {}
		if (x.status >= 200 && x.status < 400 && x.response != null)
			return new Buffer(haxe.io.Bytes.ofData(cast x.response));
		#end
		return new Buffer(haxe.io.Bytes.alloc(0));
	}

	public static function statSync(path:String):js.node.fs.Stats return new js.node.fs.Stats();
	public static function lstatSync(path:String):js.node.fs.Stats return new js.node.fs.Stats();
	public static function renameSync(oldPath:String, newPath:String):Void {}
	public static function unlinkSync(path:String):Void {}
	public static function writeFileSync(path:String, data:Dynamic):Void {}
	public static function appendFileSync(path:String, data:Dynamic):Void {}
	public static function mkdirSync(path:String):Void {}
	public static function copyFileSync(from:String, to:String):Void {}
	public static function rmdirSync(path:String, ?opts:Dynamic):Void {}
	public static function readdirSync(path:String):Array<String> return [];
	public static function accessSync(path:String, ?mode:Int):Void {}
	public static function watch(path:String, cb:Dynamic):js.node.fs.FSWatcher return new js.node.fs.FSWatcher();
}

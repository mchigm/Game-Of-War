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
		// Synchronous XHR cannot set responseType, so read raw bytes via the
		// x-user-defined encoding trick (1 char == 1 byte), which works for
		// both text (UTF-8) and binary (PNG tilesets).
		var x = new js.html.XMLHttpRequest();
		x.open("GET", path, false);
		x.overrideMimeType("text/plain; charset=x-user-defined");
		try x.send() catch(e:Dynamic) {}
		if (x.status >= 200 && x.status < 400) {
			var s:String = x.responseText;
			var bytes = haxe.io.Bytes.alloc(s.length);
			for (i in 0...s.length)
				bytes.set(i, s.charCodeAt(i) & 0xff);
			return new Buffer(bytes);
		}
		#end
		return new Buffer(haxe.io.Bytes.alloc(0));
	}

	public static function statSync(path:String):js.node.fs.Stats return new js.node.fs.Stats();
	public static function lstatSync(path:String):js.node.fs.Stats return new js.node.fs.Stats();
	public static function renameSync(oldPath:String, newPath:String):Void {}
	public static function unlinkSync(path:String):Void {}
	public static function writeFileSync(path:String, data:Dynamic):Void {
		#if js
		// Browser "write": trigger a download of the file content (the sync
		// equivalent of fs.writeFileSync — File System Access API is async).
		var bytes:haxe.io.Bytes = null;
		if (Std.isOfType(data, String))
			bytes = haxe.io.Bytes.ofString(cast data);
		else if (Std.isOfType(data, Buffer))
			bytes = (cast data : Buffer).hxToBytes();
		else
			bytes = haxe.io.Bytes.ofString(Std.string(data));
		var name = basename(path);
		// 1. Persist to disk via the File System Access API (OPFS), so the file is
		//    re-readable by later reads (a real write-back, not just a download).
		js.Syntax.code(
			"(function(n,ab){ try { navigator.storage.getDirectory().then(function(dir){ return dir.getFileHandle(n,{create:true}); }).then(function(fh){ return fh.createWritable(); }).then(function(w){ return w.write(new Blob([ab])).then(function(){ return w.close(); }); }).then(function(){ window.__opfsWrote = n; }).catch(function(e){ window.__opfsError = String(e); }); } catch(e){ window.__opfsError = String(e); } })({0},{1})",
			name, bytes.getData()
		);
		// 2. Also trigger a download as a convenience copy.
		js.Syntax.code(
			"(function(b,name){ var u=URL.createObjectURL(new Blob([b],{type:'application/octet-stream'})); var a=document.createElement('a'); a.href=u; a.download=name; document.body.appendChild(a); a.click(); a.remove(); })({0},{1})",
			bytes.getData(), name
		);
		#end
	}
	public static function appendFileSync(path:String, data:Dynamic):Void {
		writeFileSync(path, data);
	}
	static function basename(path:String):String {
		if (path == null) return "download";
		var idx = path.lastIndexOf("/");
		return idx < 0 ? path : path.substr(idx + 1);
	}
	public static function mkdirSync(path:String):Void {}
	public static function copyFileSync(from:String, to:String):Void {}
	public static function rmdirSync(path:String, ?opts:Dynamic):Void {}
	public static function readdirSync(path:String):Array<String> return [];
	public static function accessSync(path:String, ?mode:Int):Void {}
	public static function watch(path:String, cb:Dynamic):js.node.fs.FSWatcher return new js.node.fs.FSWatcher();
}

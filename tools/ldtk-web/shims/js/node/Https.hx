package js.node;
typedef HttpsRequestOptions = {
	var hostname:String;
	var path:String;
	var method:String;
	var ?headers:Dynamic;
}
class Https {
	public static function get(options:HttpsRequestOptions, cb:(res:IncomingMessage)->Void):ClientRequest return new ClientRequest();
}
class IncomingMessage {
	public var aborted:Bool = false;
	public var statusCode:Int = 200;
	public function new() {}
	public function on(event:String, cb:Dynamic):Void {}
}
class ClientRequest {
	public function new() {}
	public function on(event:String, cb:Dynamic):ClientRequest return this;
}

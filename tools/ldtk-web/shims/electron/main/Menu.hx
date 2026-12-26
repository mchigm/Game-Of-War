package electron.main;
class Menu {
	public function new() {}
	public static function buildFromTemplate(template:Dynamic):Menu return new Menu();
	public static function setApplicationMenu(menu:Dynamic):Void {}
}

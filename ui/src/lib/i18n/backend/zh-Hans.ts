import type { BackendCatalog } from "../languages";

/** Backend texts in Simplified Chinese. */
export const zhHansBackend: BackendCatalog = {
  // Not found and invalid input
  "There is no photo {id}.": "没有编号为 {id} 的照片。",
  "There is no project {id}.": "没有编号为 {id} 的项目。",
  "There is no person {id}.": "没有编号为 {id} 的人物。",
  "There is no model `{id}`.": "没有名为“{id}”的模型。",
  "There is no import folder {id}.": "没有编号为 {id} 的导入文件夹。",
  "A rating must be 0-5, got {stars}.":
    "星级必须在 0 到 5 之间，收到的是 {stars}。",
  "A name has at most {max} characters.": "名称最多 {max} 个字符。",
  "A project needs at least one photo.": "项目至少需要一张照片。",
  "Person {id} is merged into person {other}; merge into that one.":
    "人物 {id} 已合并到人物 {other}；请合并到后者。",
  "Person {id} is not merged into anyone.": "人物 {id} 没有合并到任何人。",
  "Select at least two photos or series to merge.":
    "请至少选中两张照片或两个系列再合并。",
  "There is nothing to split: this photo is alone.":
    "没有可拆分的内容：这张照片单独存在。",
  "Photo {id} is not in the series to split.": "照片 {id} 不在要拆分的系列中。",
  "The series already starts with this photo.": "这个系列已经从这张照片开始。",
  "There are too many hand-made series.": "手动创建的系列太多了。",
  "Type what to search for.": "请输入要搜索的内容。",
  "Searching needs the CLIP image encoder: download it under AI models.":
    "搜索需要 CLIP 图像编码器：请在“AI 模型”中下载。",
  "Searching by text needs the CLIP text encoder: download it under AI models.":
    "按文字搜索需要 CLIP 文本编码器：请在“AI 模型”中下载。",
  // Disks, folders and files
  "the disk holding the catalog is full": "存放目录的磁盘已满",
  "the disk holding the thumbnail cache is full": "存放缩略图缓存的磁盘已满",
  "catalog storage error: {error}": "目录存储出错：{error}",
  "No library folder is set.": "尚未设置图库文件夹。",
  "no library folder is set": "尚未设置图库文件夹",
  "Choose a library folder first.": "请先选择图库文件夹。",
  "it does not exist": "它不存在",
  "permission denied": "没有权限",
  "it is not a folder": "它不是文件夹",
  "it is not writable": "无法写入",
  "it is not writable ({error})": "无法写入（{error}）",
  "cannot read {file}: {error}": "无法读取 {file}：{error}",
  "cannot read {file}": "无法读取 {file}",
  "Cannot read {file}: {error}": "无法读取 {file}：{error}",
  "cannot write {file}: {error}": "无法写入 {file}：{error}",
  "cannot delete {file}: {error}": "无法删除 {file}：{error}",
  "cannot move {file}: {error}": "无法移动 {file}：{error}",
  "{file} is outside the folder": "{file} 不在该文件夹内",
  "{file} is outside the library": "{file} 不在图库内",
  "{file} is missing": "找不到 {file}",
  "{file} changed since it was imported": "{file} 在导入后发生了更改",
  "Cannot decode the photo: {error}": "无法解码照片：{error}",
  "not a readable image": "不是可读取的图像",
  "the RAW decoder failed on this file": "RAW 解码器无法处理此文件",
  // Import
  "the library disk is full; importing continues when space is freed":
    "图库所在磁盘已满；释放空间后会继续导入",
  "the disk holding the catalog is full; importing continues when space is freed":
    "存放目录的磁盘已满；释放空间后会继续导入",
  "Resuming {count} photos interrupted when the app stopped":
    "继续处理应用停止时中断的 {count} 张照片",
  "Cannot read the import queue: {error}": "无法读取导入队列：{error}",
  "{free} free in {folder}, {file} needs {size}":
    "{folder} 中剩余 {free}，{file} 需要 {size}",
  "Importing resumed": "已继续导入",
  "Importing paused: {reason} ({detail})": "导入已暂停：{reason}（{detail}）",
  "Importing paused: {reason}": "导入已暂停：{reason}",
  "choose a library folder in Settings": "请在设置中选择图库文件夹",
  "the folder {folder} is not available ({reason})":
    "文件夹 {folder} 不可用（{reason}）",
  "the library folder {folder} is not available ({reason})":
    "图库文件夹 {folder} 不可用（{reason}）",
  "a different file already exists at the destination":
    "目标位置已存在另一个文件",
  "the copy did not match the original twice; the destination disk may be failing":
    "副本两次与原始文件不一致；目标磁盘可能有故障",
  "another file appeared at the destination during the import":
    "导入期间目标位置出现了另一个文件",
  "the file changed while it was being imported; it will be imported again":
    "文件在导入过程中发生了更改；稍后会重新导入",
  "{file}: original kept, {reason}. Later originals that cannot be deleted are not listed.":
    "{file}：已保留原始文件，{reason}。之后无法删除的原始文件不再列出。",
  "its files were not found; it is imported again if they reappear":
    "找不到它的文件；如果文件再次出现，会重新导入",
  "{file} changed since it was found; it will be imported again":
    "{file} 在被发现后发生了更改；稍后会重新导入",
  "no RAW or image file": "没有 RAW 或图像文件",
  "{file} is already in the library": "{file} 已在图库中",
  "{name}: skipped, {message}": "{name}：已跳过，{message}",
  "{file} was deleted as a reject on {date}":
    "{file} 已于 {date} 作为已排除的照片删除",
  "invalid folder structure: {error}": "文件夹结构无效：{error}",
  "the photo is in the catalog but cannot be found":
    "照片在目录中，但找不到文件",
  "{name}: catalogued in place": "{name}：已就地加入目录",
  "{name}: imported to {target}": "{name}：已导入到 {target}",
  "Cannot watch {folder} for new photos ({reason}); it is still scanned periodically":
    "无法监视 {folder} 中的新照片（{reason}）；仍会定期扫描",
  "Cannot read import folder {folder}: {reason}":
    "无法读取导入文件夹 {folder}：{reason}",
  "Cannot read folder {folder}: {reason}": "无法读取文件夹 {folder}：{reason}",
  "Cannot queue {file}: {error}": "无法将 {file} 加入队列：{error}",
  "Found {count} new photos in {folder}": "在 {folder} 中发现 {count} 张新照片",
  "The folder must be an absolute path, got `{folder}`.":
    "文件夹必须是绝对路径，收到的是“{folder}”。",
  "Cannot read `{folder}`: {reason}.": "无法读取“{folder}”：{reason}。",
  "Only the open folder is culled; open another folder instead.":
    "只能对当前打开的文件夹选片；请改为打开另一个文件夹。",
  "Import from a folder outside the library folder.":
    "请从图库文件夹以外的文件夹导入。",
  "Added import folder {folder}": "已添加导入文件夹 {folder}",
  "Removed import folder {folder}": "已移除导入文件夹 {folder}",
  "Importing {count} photos again that were deleted as rejects":
    "重新导入 {count} 张曾作为已排除照片删除的照片",
  "Retrying {count} failed photos": "正在重试 {count} 张失败的照片",
  "Choose a folder, not a whole disk.": "请选择文件夹，而不是整个磁盘。",
  "`{folder}` holds or is inside your library; its photos are culled in the library.":
    "“{folder}”包含你的图库或位于图库内；其中的照片请在图库中选片。",
  // Deleting originals and rejects
  "Originals are being deleted already.": "已在删除原始文件。",
  "The library folder and this import folder overlap; nothing is deleted.":
    "图库文件夹与此导入文件夹重叠；不会删除任何文件。",
  "Deleting originals is turned off for this folder.":
    "此文件夹已关闭删除原始文件。",
  "Deleting originals is turned off in Settings.":
    "删除原始文件已在设置中关闭。",
  "Photos from this folder are still being imported.":
    "此文件夹中的照片仍在导入。",
  "Cannot delete from {folder}: {why}. A locked memory card cannot be cleared.":
    "无法从 {folder} 删除：{why}。已锁定的存储卡无法清理。",
  "cannot delete from {folder}: {why}": "无法从 {folder} 删除：{why}",
  "it was imported again since the plan": "制定计划后它又被重新导入",
  "the photo is no longer in the library": "照片已不在图库中",
  "{reason}; {deleted} of its files were deleted already":
    "{reason}；它的 {deleted} 个文件已被删除",
  "{file} changed while it was being checked": "{file} 在检查过程中发生了更改",
  "{file} is not in the library": "{file} 不在图库中",
  "{file} is the library's own copy": "{file} 是图库自己的副本",
  "the library copy of {file} could not be made safe: {error}":
    "无法确保 {file} 的图库副本安全：{error}",
  "the library copy of {file} changed": "{file} 的图库副本发生了更改",
  "the library copy of {file} is missing": "找不到 {file} 的图库副本",
  "Only a folder culled in place can be cleared; the library never is.":
    "只能清理就地选片的文件夹；图库永远不会被清理。",
  "its copy {file} changed since it was copied":
    "它的副本 {file} 在复制后发生了更改",
  "its copy {file} is missing": "找不到它的副本 {file}",
  "{file} changed since it was copied": "{file} 在复制后发生了更改",
  "Rejects are being deleted already.": "已在删除已排除的照片。",
  "In a folder culled in place, clear the folder instead; the library's rejects are not touched there.":
    "在就地选片的文件夹中，请改用清理文件夹；那里不会改动图库中已排除的照片。",
  "The library folder {folder} cannot be read; nothing is deleted.":
    "无法读取图库文件夹 {folder}；不会删除任何文件。",
  "The rejects changed since you looked; review them again.":
    "你查看之后，已排除的照片有变化；请重新检查。",
  "it is not a reject any more": "它已不再是被排除的照片",
  "its files were deleted but the catalog could not be updated: {error}":
    "它的文件已删除，但无法更新目录：{error}",
  "Rejects are being moved or deleted; wait for it to finish.":
    "正在移动或删除已排除的照片；请等待完成。",
  "There is no move to undo.": "没有可撤销的移动。",
  "Only the latest move ({latest}) can be undone.":
    "只能撤销最近一次移动（{latest}）。",
  // Export
  "An export is already running.": "已有导出正在进行。",
  "The export folder must be an absolute path, got `{folder}`.":
    "导出文件夹必须是绝对路径，收到的是“{folder}”。",
  "Cannot export to `{folder}`: {reason}.": "无法导出到“{folder}”：{reason}。",
  "Choose an export folder outside the library.":
    "请选择图库以外的导出文件夹。",
  "The size must be above 0 and the quality 1-100.":
    "尺寸必须大于 0，质量必须在 1 到 100 之间。",
  "the photo was removed": "照片已被移除",
  "the photo has no image file": "照片没有图像文件",
  "the copies were made but not recorded: {error}":
    "副本已生成，但未能记录：{error}",
  "{file} was not written correctly": "{file} 未能正确写入",
  "cannot export {file}: {error}": "无法导出 {file}：{error}",
  // Settings
  "The library in `{folder}` already has {photos} photos; choosing a different library folder is not supported yet.":
    "“{folder}”中的图库已有 {photos} 张照片；目前还不支持更换图库文件夹。",
  "The library folder must be an absolute path, got `{folder}`.":
    "图库文件夹必须是绝对路径，收到的是“{folder}”。",
  "Cannot use `{folder}` as the library folder: {reason}. Choose an existing folder you can write to.":
    "无法将“{folder}”用作图库文件夹：{reason}。请选择一个你可以写入的现有文件夹。",
  "The longest pause in a series": "系列内的最长间隔",
  "The longest pause in a time group": "时间组内的最长间隔",
  "The GPS jump of a time group": "时间组的 GPS 跳变距离",
  "The pose tolerance": "姿势容差",
  "The view angle tolerance": "视角容差",
  "{what} must be {min}–{max}, got {value}.":
    "{what}必须在 {min}–{max} 之间，收到的是 {value}。",
  "The similarity limit for series must be 0–32, got {value}.":
    "系列的相似度上限必须在 0–32 之间，收到的是 {value}。",
  "How readily a new series starts must be 0–100, got {value}.":
    "开始新系列的难易程度必须在 0–100 之间，收到的是 {value}。",
  "Ranking weights must be zero or more, and at least one must be above zero.":
    "排名权重必须大于或等于零，且至少有一项大于零。",
  "Watched folders must be rescanned at least once a day (0–1440 minutes), got {value}.":
    "监视的文件夹每天至少要重新扫描一次（0–1440 分钟），收到的是 {value}。",
  "The auto-pick quality must be 0–100%, got {value}%.":
    "自动留用的质量必须在 0–100% 之间，收到的是 {value}%。",
  "Your taste's share of the aesthetic score must be 0–100%, got {value}%.":
    "个人品味在美学得分中的占比必须在 0–100% 之间，收到的是 {value}%。",
  "Background work can wait for 1–240 minutes without use, got {value}.":
    "后台工作可以等待 1–240 分钟无人使用，收到的是 {value}。",
  "The backup style cannot be the main style: it rates how much a photo is worth keeping, not how good it is. Choose another main style.":
    "“值得备份”不能作为主风格：它评价的是照片有多值得保留，而不是照片有多好。请选择其他主风格。",
  "The critic's server must be an http:// or https:// address, got `{server}`.":
    "AI 点评的服务器必须是 http:// 或 https:// 地址，收到的是“{server}”。",
  "Choose a model for critiques.": "请选择用于点评的模型。",
  "The critique's share of the aesthetic score must be 0–100%, got {value}%.":
    "点评在美学得分中的占比必须在 0–100% 之间，收到的是 {value}%。",
  "The RAW potential's share of the critique rating must be 0–100%, got {value}%.":
    "RAW 潜力在点评评分中的占比必须在 0–100% 之间，收到的是 {value}%。",
  "The rubric is too long: at most {max} characters.":
    "点评标准太长：最多 {max} 个字符。",
  "The photo rule has too many conditions.": "照片规则的条件太多。",
  "A group of the photo rule has no condition.": "照片规则中有一组没有条件。",
  "A range of the photo rule needs a value.": "照片规则中有一个范围缺少数值。",
  "A range of the photo rule ends before it starts.":
    "照片规则中有一个范围的终点小于起点。",
  "A range of the photo rule has an impossible value.":
    "照片规则中有一个范围的数值不可能成立。",
  "Stars in the photo rule must be 1-5.":
    "照片规则中的星级必须在 1 到 5 之间。",
  "Name the camera or lens in the photo rule.":
    "请在照片规则中填写相机或镜头的名称。",
  // Folder structure
  "The template is empty.": "模板为空。",
  "Unknown token `{token}`. Available tokens: {tokens}.":
    "未知的标记“{token}”。可用的标记：{tokens}。",
  "A `{` is not closed. Tokens look like `{year}`.":
    "有一个 `{` 没有闭合。标记的写法是 `{year}`。",
  "A `}` has no matching `{`.": "有一个 `}` 没有对应的 `{`。",
  "The template must end with `.{ext}` so files keep their type and RAW+JPEG pairs keep matching names.":
    "模板必须以 `.{ext}` 结尾，这样文件会保留类型，RAW+JPEG 照片对的名称也会保持一致。",
  "`{ext}` can only be used once, at the very end.":
    "`{ext}` 只能使用一次，且必须在最末尾。",
  "The template must not start with `/`; it is relative to the library folder.":
    "模板不能以 `/` 开头；它是相对于图库文件夹的路径。",
  "The template must not contain `..`.": "模板不能包含 `..`。",
  "By date": "按日期",
  "By date and place": "按日期和地点",
  "By month": "按月份",
  "By country, then date": "按国家，再按日期",
  "By date and camera": "按日期和相机",
  "Renamed by capture time": "按拍摄时间重命名",
  "RAW+JPEG taken in Lisbon": "在里斯本拍摄的 RAW+JPEG",
  "Phone photo without location": "没有位置信息的手机照片",
  "Scan with no date": "没有日期的扫描件",
  // AI models
  "CLIP ViT-L/14 image encoder (OpenAI)": "CLIP ViT-L/14 图像编码器（OpenAI）",
  "Understands what photos show: scores how good they look and finds similar photos.":
    "理解照片内容：为照片的观感打分，并找出相似的照片。",
  "CLIP ViT-L/14 text encoder (OpenAI)": "CLIP ViT-L/14 文本编码器（OpenAI）",
  'Finds photos by describing them, for example "dog on a beach". Needs the image encoder.':
    '通过描述查找照片，例如 "dog on a beach"（请用英文描述）。需要图像编码器。',
  "YuNet face detector, MediaPipe face mesh and SFace":
    "YuNet 人脸检测、MediaPipe 人脸网格和 SFace",
  "Finds faces, checks whether eyes are closed and faces are sharp, and tells people apart so a series never mixes two people.":
    "查找人脸，检查是否闭眼、人脸是否清晰，并区分不同的人，避免一个系列混入两个人。",
  "RTMO-s body pose": "RTMO-s 人体姿势",
  "Finds people and their body pose, to split a shoot into poses.":
    "查找人物及其姿势，以便按姿势划分一次拍摄。",
  "Qwen3-VL 4B (built-in critic)": "Qwen3-VL 4B（内置 AI 点评）",
  "Qwen3-VL 4B (built-in)": "Qwen3-VL 4B（内置）",
  "Writes critiques of photos: what works and what does not. Runs on this computer, on the GPU when it can.":
    "为照片撰写点评：哪些地方好，哪些地方不好。在这台电脑上运行，可用时使用 GPU。",
  "{model} is downloading; cancel the download first.":
    "{model} 正在下载；请先取消下载。",
  "the model `{model}` is not downloaded": "模型“{model}”尚未下载",
  "AI scores and similar photos": "AI 得分和相似照片",
  "faces and closed eyes": "人脸和闭眼",
  "people and poses": "人物和姿势",
  "download failed: {error}": "下载失败：{error}",
  "download was corrupt: {error}": "下载的文件已损坏：{error}",
  "cannot save the model: {error}": "无法保存模型：{error}",
  "download cancelled": "下载已取消",
  "AI features need a processor with AVX2 (Intel Haswell or AMD Excavator, 2013 or later); this one lacks {what}. Everything else works.":
    "AI 功能需要支持 AVX2 的处理器（Intel Haswell 或 AMD Excavator，2013 年或更新）；这台电脑的处理器缺少 {what}。其他功能均可正常使用。",
  // The critic
  "Critiques are off. Turn them on in Settings → AI critic.":
    "点评已关闭。请在“设置”→“AI 点评”中开启。",
  "The built-in critic's model is not downloaded. Download it in Settings → AI models.":
    "内置 AI 点评的模型尚未下载。请在“设置”→“AI 模型”中下载。",
  "Cannot prepare the photo: {error}": "无法准备照片：{error}",
  "Cannot critique the photo: {error}.": "无法点评照片：{error}。",
  "The model did not answer with a critique. Try another model. It said: {reply}":
    "模型没有给出点评。请换一个模型。它的回答是：{reply}",
  "Several critiques in a row failed: {error}": "连续多次点评失败：{error}",
  "Fastest; fine on a laptop CPU, shallower critiques.":
    "最快；笔记本电脑的 CPU 也能运行，但点评较浅。",
  "Recommended: good critiques, about 8 GB of memory.":
    "推荐：点评质量好，约需 8 GB 内存。",
  "Best critiques; wants a GPU or 16 GB of memory.":
    "点评质量最好；需要 GPU 或 16 GB 内存。",
  "Download “Qwen3-VL 4B (built-in critic)” in Settings → AI models (2.9 GB).":
    "请在“设置”→“AI 模型”中下载“Qwen3-VL 4B（内置 AI 点评）”（2.9 GB）。",
  "The server has no model `{model}`. With Ollama, run `ollama pull {name}`.":
    "服务器上没有模型“{model}”。如果使用 Ollama，请运行 `ollama pull {name}`。",
  "{error}. Install Ollama (ollama.com) and start it, or check the address.":
    "{error}。请安装 Ollama（ollama.com）并启动它，或检查地址。",
  "the model did not answer: {error}": "模型没有响应：{error}",
  "the model failed: {error}": "模型出错：{error}",
  "cannot prepare the photo: {error}": "无法准备照片：{error}",
  "The built-in critic is not part of this installation ({name} was not found next to the app). Reinstall Picturesque, or use a local server.":
    "此安装不包含内置 AI 点评（在应用旁找不到 {name}）。请重新安装 Picturesque，或使用本地服务器。",
  "the built-in critic stopped ({status}): {error}":
    "内置 AI 点评已停止（{status}）：{error}",
  "the built-in critic stopped answering: {error}":
    "内置 AI 点评停止响应：{error}",
  "cannot load the model: {error}": "无法加载模型：{error}",
  // Why this score
  "You chose it as the best of its series of {count}":
    "你将它选为系列（共 {count} 张）中的最佳照片",
  "Best of its series of {count}": "系列（共 {count} 张）中的最佳照片",
  "Ranked {rank} of {count} in its series":
    "在系列中排名第 {rank}，共 {count} 张",
  "The best photo of the series has open eyes": "系列中的最佳照片是睁眼的",
  "The best photo of the series is sharper": "系列中的最佳照片更清晰",
  "The best photo of the series looks better": "系列中的最佳照片观感更好",
  "Eyes closed ({count} of {people} people): the score is lowered to {factor}":
    "闭眼（{people} 人中有 {count} 人）：得分降至 {factor}",
  "Eyes closed: the score is halved": "闭眼：得分减半",
  "Eyes open": "睁眼",
  "Face in focus": "人脸对焦清晰",
  "Face is soft ({value})": "人脸不清晰（{value}）",
  "Sharp ({value})": "清晰（{value}）",
  "Blurry or out of focus (sharpness {value})": "模糊或失焦（锐度 {value}）",
  "Well exposed": "曝光良好",
  "Overexposed: bright areas are blown out": "曝光过度：亮部溢出",
  "Underexposed: dark areas lose detail": "曝光不足：暗部丢失细节",
  "Noisy (low noise {value})": "噪点多（低噪点 {value}）",
  "Looks appealing (aesthetic {value})": "观感吸引人（美学 {value}）",
  "Looks plain (aesthetic {value})": "观感平淡（美学 {value}）",
  "Like the photos you pick (your taste {value})":
    "与你留用的照片相似（个人品味 {value}）",
  "Like the photos you reject (your taste {value})":
    "与你排除的照片相似（个人品味 {value}）",
  "The critic ranks it among your best (top {value}%)":
    "AI 点评将它排在你最好的照片之列（前 {value}%）",
  "The critic ranks it below most of your photos (bottom {value}%)":
    "AI 点评将它排在你大多数照片之后（后 {value}%）",
  "Rated as a RAW file: the critic's {rating} is raised toward the {potential} it could reach after editing":
    "按 RAW 文件评分：AI 点评的 {rating} 分会向后期处理后可达到的 {potential} 分提高",
  // Insights: camera settings
  "ISO 200 or lower": "ISO 200 或更低",
  "ISO above 3200": "ISO 高于 3200",
  "1/30 s or longer": "1/30 秒或更慢",
  "between 1/250 and 1/30 s": "1/250 至 1/30 秒",
  "1/250 s or faster": "1/250 秒或更快",
  "wider than f/2.8": "大于 f/2.8 的光圈",
  "f/2.8 to f/5.6": "f/2.8 至 f/5.6",
  "f/5.6 to f/11": "f/5.6 至 f/11",
  "f/11 or narrower": "f/11 或更小的光圈",
  "under 24 mm": "24 mm 以下",
  "24 to 50 mm": "24 至 50 mm",
  "50 to 100 mm": "50 至 100 mm",
  "100 mm or longer": "100 mm 或更长",
  // Insights: advice
  "You tend to overexpose": "你常常曝光过度",
  "Dial in about -2/3 EV of exposure compensation, switch on the highlight warning or the histogram, and expose for the brightest part that matters. Shoot RAW: it recovers far more from a slightly dark frame than from blown highlights.":
    "将曝光补偿调到约 -2/3 EV，开启高光警告或直方图，并以画面中最重要的亮部为准曝光。拍摄 RAW：从略暗的画面中能找回的细节，远多于从溢出的高光中找回的。",
  "You tend to underexpose": "你常常曝光不足",
  "Try +2/3 EV, and check that the histogram does not pile up on the left. Raise the ISO rather than accept a dark frame: lifting shadows afterwards adds more noise than a higher ISO would.":
    "试试 +2/3 EV，并确认直方图没有堆积在左侧。宁可提高 ISO，也不要接受偏暗的画面：后期提亮暗部带来的噪点比提高 ISO 更多。",
  "Focus often lands in the wrong place": "对焦常常落在错误的位置",
  "Use a single focus point, or eye and subject detection, on the subject itself. Focus before you recompose, stop down a little for margin, and zoom in to check sharpness on the shots that matter.":
    "使用单点对焦，或眼部和主体识别，对准主体本身。先对焦再重新构图，稍微收小光圈以留出余量，重要的照片要放大检查清晰度。",
  "Motion blur is costing you sharp shots": "运动模糊让你错失清晰的照片",
  "Keep the shutter time at 1/focal length or faster (twice that on a high-resolution body), 1/500 s or faster for moving subjects, and switch on stabilisation. Raise the ISO to afford it.":
    "快门速度保持在 1/焦距或更快（高像素机身再快一倍），拍摄运动主体用 1/500 秒或更快，并开启防抖。为此可以提高 ISO。",
  "Your subject is often awkwardly placed": "主体的位置常常不理想",
  "Decide where the subject sits before you shoot: centre it when the scene is simple or symmetrical, otherwise put it on a third line with room in the direction it faces or moves. Step closer or change your position instead of fixing it with a crop afterwards.":
    "拍摄前先决定主体放在哪里：场景简单或对称时居中，否则放在三分线上，并在主体朝向或移动的方向留出空间。走近一些或换个位置，而不是留到后期再补救。",
  "The frame cuts through your subject": "画面边缘切到了主体",
  "Check the edges before you press the shutter. Leave room around heads, hands and feet, or crop at a clear break, not at a joint. Zoom out or step back and crop later if you cannot get it right in the camera.":
    "按下快门前检查画面边缘。在头、手和脚周围留出空间，或在明确的位置裁切，不要切在关节处。如果拍摄时难以做到，就拉远或后退一些，后期再裁剪。",
  "Backgrounds compete with your subject": "背景与主体争抢注意力",
  "Take a step to the side to change what is behind the subject, get closer, or open the aperture to blur the background. Look at the edges of the frame for bright spots and lines before you shoot.":
    "往旁边挪一步，改变主体后面的内容；也可以靠近一些，或开大光圈虚化背景。拍摄前看看画面边缘有没有亮斑和线条。",
  "Noise shows in your photos": "你的照片中有明显噪点",
  "Look for more light, open the aperture, or slow the shutter with support before raising the ISO. Expose so the histogram reaches the right without clipping, so you need not brighten later, and use noise reduction in the RAW editor.":
    "提高 ISO 之前，先寻找更多光线、开大光圈，或在有支撑时放慢快门。曝光时让直方图靠近右侧但不溢出，这样后期就不必提亮，并在 RAW 编辑软件中使用降噪。",
  "Colour and white balance often miss": "色彩和白平衡常常不准",
  "Shoot RAW so white balance can be set afterwards, set it by hand in mixed light, and use a grey card or a Kelvin preset when colour matters.":
    "拍摄 RAW，以便后期设置白平衡；混合光线下手动设置白平衡；对色彩要求高时使用灰卡或色温预设。",
  "Horizons are tilting": "地平线倾斜",
  "Switch on the camera's grid or electronic level and line it up with a clear horizontal. Straighten in the editor when the scene has no true horizontal.":
    "开启相机的网格线或电子水平仪，并与明显的水平线对齐。场景中没有真正的水平线时，在后期拉直。",
  "The light is often flat or harsh": "光线常常平淡或生硬",
  "Shoot in the first and last hour of daylight. At midday move the subject into open shade, and use side light to give it shape.":
    "在日出后和日落前的一小时拍摄。正午时把主体移到开阔的阴影处，并利用侧光塑造立体感。",
  "The moment is often missed": "常常错过瞬间",
  "Choose a spot and wait for the gesture instead of chasing it. Use burst mode and shoot a few frames before and after the peak.":
    "选好位置，等待动作出现，而不是追着拍。使用连拍，在高潮前后多拍几张。",
  "Exposure is a recurring problem": "曝光是反复出现的问题",
  "Check the histogram and the highlight warning on important shots. Redo the critiques to learn whether you tend to over- or underexpose.":
    "拍摄重要照片时查看直方图和高光警告。重新点评，以了解你更容易曝光过度还是曝光不足。",
  "Focus is a recurring problem": "对焦是反复出现的问题",
  "Use a single focus point or subject detection, keep the shutter fast enough for the focal length, and check sharpness before you move on. Redo the critiques to learn whether the misses are focus or movement.":
    "使用单点对焦或主体识别，让快门速度与焦距相称，并在离开前检查清晰度。重新点评，以了解问题出在对焦还是移动。",
  "Composition is a recurring problem": "构图是反复出现的问题",
  "Decide what the picture is about before you shoot, place the subject on purpose, and check the edges of the frame. Redo the critiques to learn what goes wrong most.":
    "拍摄前先想清楚这张照片要表达什么，有意识地安排主体位置，并检查画面边缘。重新点评，以了解最常出错的地方。",
  "Your noisy photos cluster at high ISO: before going there, try a wider aperture, a slower shutter with support, or more light.":
    "你的噪点照片集中在高 ISO：在提高 ISO 之前，先试试更大的光圈、有支撑时更慢的快门，或更多的光线。",
  "Most of them were shot with a slow shutter: use a faster one, or stabilisation and a support.":
    "其中大多数是用慢速快门拍摄的：请用更快的快门，或使用防抖和支撑。",
  "At wide apertures the zone of sharpness is thin: stop down towards f/4 to f/5.6 when focus has to be exact.":
    "大光圈下清晰范围很薄：需要精确对焦时，请收小到 f/4 至 f/5.6。",
  "With long lenses small shakes show: shoot faster than 1/focal length, or use a support.":
    "长焦镜头会放大细微的抖动：快门速度要快于 1/焦距，或使用支撑。",
  "You overexpose most with wide apertures: in bright light use a faster shutter or a lower ISO, or a neutral-density filter.":
    "你在大光圈下最容易曝光过度：光线强时使用更快的快门、更低的 ISO，或中性密度滤镜。",
  "You overexpose most with slow shutter times: a faster shutter or a lower ISO keeps the highlights.":
    "你在慢速快门下最容易曝光过度：更快的快门或更低的 ISO 可以保住高光。",
  "You underexpose most at low ISO: allow a higher ISO or a longer shutter instead.":
    "你在低 ISO 下最容易曝光不足：请允许更高的 ISO 或更慢的快门。",
  "You underexpose most with fast shutter times, which leave too little light: raise the ISO or open the aperture.":
    "你在高速快门下最容易曝光不足，因为进光太少：请提高 ISO 或开大光圈。",
  "With long lenses the frame is tight: step back, or zoom out and crop later.":
    "长焦镜头的画面很紧：后退一些，或拉远后再裁剪。",
  "Wide lenses push the subject towards the edges: step closer and place it on purpose, centred or on a third.":
    "广角镜头会把主体推向边缘：走近一些，有意识地把主体放在中央或三分线上。",
  "With narrow apertures the background stays sharp: open up, or move the subject away from what is behind it.":
    "小光圈下背景仍然清晰：请开大光圈，或让主体远离身后的物体。",
  "Named in {percent}% of your recent critiques ({count} photos)":
    "在你近期 {percent}% 的点评中被提到（{count} 张照片）",
  "{times}× as often ({setting})": "出现频率是平时的 {times} 倍（{setting}）",
};

//! Simplified Chinese. The words are those of the interface
//! (`docs/development/translations.rst`).

use super::{Language, Tray};
use crate::background::PauseReason;
use crate::work::Work;

pub(super) static SIMPLIFIED_CHINESE: Language = Language {
    code: "zh-Hans",
    name: "Simplified Chinese (简体中文)",
    critiques: "\
The reader took the photo and is not in it: 你 is the reader only, never the people in the photo, \
who are 他, 她, 两人, 这对情侣, 孩子, 人物. Use full-width punctuation, end sentences with 。 and put a \
space between Chinese and Latin letters or digits. Usual terms: 构图 composition, 画面 frame, \
主体 subject, 光线 light, 逆光 backlight, 曝光 exposure, 过曝 overexposed, 高光 highlights, 暗部 shadows, \
对焦 focus, 景深 depth of field, 虚化 blur, 更大的光圈 wider aperture, 更小的光圈 narrower aperture, \
f 值 f-number, 快门速度 shutter speed, 噪点 noise, 白平衡 white balance, 裁剪 crop, 拉直 straighten, \
地平线 horizon, 三分线 rule of thirds, 引导线 leading lines, 杂乱 cluttered, \
衬托人物 flattering the subjects, 抓拍 candid, 瞬间 moment, 连拍 burst.",
    tray: Tray {
        show: "显示 Picturesque Plus",
        quit: "退出",
        work,
    },
};

fn work(work: &Work) -> String {
    match work {
        Work::Importing { done, total } => format!("正在导入：{done}/{total}"),
        Work::Scanning => "正在扫描导入文件夹".into(),
        Work::DeletingOriginals { done, total } => format!("正在删除原始文件：{done}/{total}"),
        Work::DeletingRejects { done, total } => format!("正在删除已排除的照片：{done}/{total}"),
        Work::Exporting { done, total } => format!("正在导出：{done}/{total}"),
        Work::Downloading { name } => format!("正在下载 {name}"),
        Work::Analyzing { done, total } => format!("正在分析：{done}/{total}"),
        Work::Critiquing { done, total } => format!("正在撰写点评：{done}/{total}"),
        Work::AnalysisWaits(reason) => format!("分析正在等待{}", because(reason.as_ref())),
        Work::CritiquesWait(reason) => format!("点评正在等待{}", because(reason.as_ref())),
    }
}

fn because(reason: Option<&PauseReason>) -> String {
    let why = match reason {
        None => return String::new(),
        Some(PauseReason::InUse { minutes }) => format!("电脑 {minutes} 分钟无人使用"),
        Some(PauseReason::ScreenInUse) => "有应用让屏幕保持常亮".into(),
        Some(PauseReason::Busy) => "其他程序正在大量占用处理器".into(),
        Some(PauseReason::Memory) => "可用内存不足以加载模型".into(),
        Some(PauseReason::Import) => "正在导入照片".into(),
        Some(PauseReason::Analysis) => "正在分析照片".into(),
        Some(PauseReason::Battery) => "电脑正在使用电池供电".into(),
        Some(PauseReason::CacheFull) => "存放缩略图缓存的磁盘已满".into(),
        Some(PauseReason::CatalogFull) => "存放目录的磁盘已满".into(),
        Some(PauseReason::Problem { message }) => message.clone(),
    };
    format!("：{why}")
}

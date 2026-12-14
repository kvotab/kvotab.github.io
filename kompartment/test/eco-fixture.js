/**
 * Test fixtures for the .eco importer.
 *
 * The model.xml below is written by hand to match what
 * real project files carry: the same element names,
 * attribute names, id references and CDATA usage. It is small on purpose: the
 * real project files the importer was measured against (see INTERNALS.md,
 * "Importing .eco projects") are megabytes each and not part of this
 * repository, and a fixture is for exercising one rule at a time.
 *
 * Also here: a minimal ZIP writer, so the reader can be exercised end to end
 * on both stored and deflated entries.
 */

const CRC_TABLE = (() => {
	const t = new Uint32Array(256);
	for (let i = 0; i < 256; i++) {
		let c = i;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[i] = c >>> 0;
	}
	return t;
})();

function crc32(bytes) {
	let c = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) {
		c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

/**
 * Compresses with whatever the host provides: CompressionStream where it
 * supports raw deflate, otherwise Node's zlib. Test-only, so reaching for a
 * Node builtin here is fine -- src/ stays dependency-free.
 */
async function deflateRaw(raw) {
	try {
		if (typeof CompressionStream !== 'undefined') {
			const s = new Blob([raw]).stream()
				.pipeThrough(new CompressionStream('deflate-raw'));
			return new Uint8Array(await new Response(s).arrayBuffer());
		}
	} catch {
		// fall through to zlib
	}
	const { deflateRawSync } = await import('node:zlib');
	return new Uint8Array(deflateRawSync(raw));
}

/**
 * @param {Array<{name: string, text: string, deflate?: boolean}>} files
 * @returns {Promise<Uint8Array>}
 */
export async function makeZip(files) {
	const enc = new TextEncoder();
	const locals = [];
	const centrals = [];
	let offset = 0;

	for (const f of files) {
		const nameBytes = enc.encode(f.name);
		// A result file is bytes rather than text.
		const raw = f.bytes ?? enc.encode(f.text);
		const crc = crc32(raw);

		let stored = raw;
		let method = 0;
		if (f.deflate) {
			stored = await deflateRaw(raw);
			method = 8;
		}

		const lfh = new Uint8Array(30 + nameBytes.length);
		const lv = new DataView(lfh.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(4, 20, true);        // version needed
		lv.setUint16(6, 0x800, true);     // UTF-8 names
		lv.setUint16(8, method, true);
		lv.setUint16(10, 0, true);        // time
		lv.setUint16(12, 0, true);        // date
		lv.setUint32(14, crc, true);
		lv.setUint32(18, stored.length, true);
		lv.setUint32(22, raw.length, true);
		lv.setUint16(26, nameBytes.length, true);
		lv.setUint16(28, 0, true);
		lfh.set(nameBytes, 30);

		locals.push(lfh, stored);

		const cdh = new Uint8Array(46 + nameBytes.length);
		const cv = new DataView(cdh.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(4, 20, true);
		cv.setUint16(6, 20, true);
		cv.setUint16(8, 0x800, true);
		cv.setUint16(10, method, true);
		cv.setUint32(16, crc, true);
		cv.setUint32(20, stored.length, true);
		cv.setUint32(24, raw.length, true);
		cv.setUint16(28, nameBytes.length, true);
		cv.setUint32(42, offset, true);
		cdh.set(nameBytes, 46);
		centrals.push(cdh);

		offset += lfh.length + stored.length;
	}

	const cdSize = centrals.reduce((n, c) => n + c.length, 0);
	const eocd = new Uint8Array(22);
	const ev = new DataView(eocd.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(8, files.length, true);
	ev.setUint16(10, files.length, true);
	ev.setUint32(12, cdSize, true);
	ev.setUint32(16, offset, true);

	const parts = [...locals, ...centrals, eocd];
	const total = parts.reduce((n, p) => n + p.length, 0);
	const out = new Uint8Array(total);
	let p = 0;
	for (const part of parts) { out.set(part, p); p += part.length; }
	return out;
}

/** Seconds per year as Ecolego's files hold a half-life: its `year`, 365.2425 days. */
const YEAR_S = 31556952;

/**
 * A model.xml exercising: nuclides with half-lives, a decay pair, a root index
 * list, a sub-set and a mapped list, compartments with default and indexed
 * entries, a transfer with an open end, a per-index parameter, an expression,
 * and an unsupported block type.
 */
export const MODEL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Test import">
		<comment><![CDATA[A synthetic project for the importer tests]]></comment>
	</project-properties>

	<material-model>
		<nuclide name="Cs-137">
			<id>nuc-cs</id>
			<half-life>${30.08 * YEAR_S}</half-life>
			<z>55</z><a>137</a>
		</nuclide>
		<nuclide name="Ba-137m">
			<id>nuc-ba</id>
			<half-life>${2.552 * 60}</half-life>
			<z>56</z><a>137</a>
		</nuclide>
	</material-model>

	<index-list-model>
		<index-list name="Nuclides">
			<id>il-nuc</id>
			<index name="Cs-137" enabled="true"><id>ix-cs</id></index>
			<index name="Ba-137m" enabled="true"><id>ix-ba</id></index>
		</index-list>
		<index-list name="Landscape objects">
			<id>il-obj</id>
			<index name="Lake" enabled="true"><id>ix-lake</id></index>
			<index name="Mire" enabled="true"><id>ix-mire</id></index>
			<index name="Forest" enabled="false"><id>ix-forest</id></index>
		</index-list>
		<index-list name="Region">
			<id>il-reg</id>
			<index name="North" enabled="true"><id>ix-north</id></index>
			<index name="South" enabled="true"><id>ix-south</id></index>
		</index-list>
		<index-list name="Wetlands">
			<id>il-wet</id>
			<index name="Lake" enabled="true"><id>ix-wlake</id></index>
			<index name="Mire" enabled="true"><id>ix-wmire</id></index>
			<sub-set of="il-obj"/>
		</index-list>
		<index-list name="ObjRegion">
			<id>il-objreg</id>
			<index name="Lake" enabled="true"><id>ix-mlake</id></index>
			<index name="Mire" enabled="true"><id>ix-mmire</id></index>
			<mapping to="il-reg">
				<map from="ix-mlake" to="ix-north"/>
				<map from="ix-mmire" to="ix-south"/>
			</mapping>
		</index-list>
	</index-list-model>

	<nuclide-decay-model>
		<decay-pair parent="Cs-137" daughter="Ba-137m" rate="0.944"/>
	</nuclide-decay-model>

	<block-model>
		<component name="Soil" type="compartment" index-lists="il-nuc,il-obj">
			<id>blk-soil</id>
			<unit>Bq</unit>
			<comment><![CDATA[Top soil layer]]></comment>
			<handle-decay>true</handle-decay>
			<entry type="compartment">
				<initial-condition><![CDATA[0]]></initial-condition>
				<lower-saturation>0</lower-saturation>
				<upper-saturation></upper-saturation>
			</entry>
			<entry type="compartment" index="ix-cs,ix-lake">
				<initial-condition><![CDATA[1.0e10]]></initial-condition>
			</entry>
		</component>

		<component name="Deep soil" type="compartment" index-lists="il-nuc,il-obj">
			<id>blk-deep</id>
			<unit>Bq</unit>
			<entry type="compartment">
				<initial-condition><![CDATA[0]]></initial-condition>
			</entry>
		</component>

		<component name="k leach" type="parameter" index-lists="il-obj">
			<id>blk-k</id>
			<unit>1/year</unit>
			<entry type="parameter">
				<value>0.001</value>
			</entry>
			<entry type="parameter" index="ix-lake">
				<value>0.05</value>
			</entry>
			<entry type="parameter" index="ix-mire">
				<value>0.02</value>
			</entry>
		</component>

		<component name="Total" type="expression" index-lists="il-obj">
			<id>blk-total</id>
			<unit>Bq</unit>
			<entry type="expression">
				<equation><![CDATA[Soil[Cs-137] + Deep_soil[Cs-137]]]></equation>
			</entry>
		</component>

		<component name="Sorption" type="lookup-table" index-lists="il-obj">
			<id>blk-lookup</id>
			<unit>m3/kg</unit>
			<lookup-option><![CDATA[Use Input Below]]></lookup-option>
			<lookup-cyclic>false</lookup-cyclic>
			<entry type="lookup-table">
				<lookup-table-time-points><![CDATA[[0.0, 500.0]]]></lookup-table-time-points>
				<lookup-table-values><![CDATA[[1.0, 4.0]]]></lookup-table-values>
			</entry>
			<entry type="lookup-table" index="ix-lake">
				<lookup-table-time-points><![CDATA[[0.0, 500.0]]]></lookup-table-time-points>
				<lookup-table-values><![CDATA[[2.0, 8.0]]]></lookup-table-values>
			</entry>
		</component>

		<component name="Retardation" type="lookup-table">
			<id>blk-lookup-arg</id>
			<argument>
				<argument-key>X</argument-key>
				<argument-name>X</argument-name>
			</argument>
			<lookup-option><![CDATA[Interpolation-Use End Values]]></lookup-option>
			<entry type="lookup-table">
				<lookup-table-time-points><![CDATA[[0.0, 10.0]]]></lookup-table-time-points>
				<lookup-table-values><![CDATA[[0.0, 20.0]]]></lookup-table-values>
			</entry>
		</component>

		<component name="Held up" type="delay" index-lists="il-obj">
			<id>blk-delay</id>
			<entry type="delay">
				<delay-target><![CDATA[blk-total]]></delay-target>
				<delay-time><![CDATA[50.0]]></delay-time>
			</entry>
		</component>

		<component name="Half way" type="discrete&#45;event">
			<id>blk-event</id>
			<entry type="discrete&#45;event">
				<first-expression><![CDATA[time]]></first-expression>
				<second-expression><![CDATA[100.0]]></second-expression>
				<direction><![CDATA[RIGHT]]></direction>
			</entry>
		</component>

		<component name="Peak total" type="min&#45;max" index-lists="il-obj">
			<id>blk-minmax</id>
			<operation><![CDATA[MAX]]></operation>
			<entry type="min&#45;max">
				<target-expression><![CDATA[blk-total]]></target-expression>
			</entry>
		</component>

		<component name="Mean total" type="running&#45;mean" index-lists="il-obj">
			<id>blk-mean</id>
			<entry type="running&#45;mean">
				<target-expression><![CDATA[blk-total]]></target-expression>
				<start-recording-event><![CDATA[blk-event]]></start-recording-event>
			</entry>
		</component>

		<component name="Time of crossing" type="snapshot">
			<id>blk-snap</id>
			<entry type="snapshot">
				<snapshot-target><![CDATA[time]]></snapshot-target>
				<snapshot-event><![CDATA[blk-event]]></snapshot-event>
				<snapshot-initial-value><![CDATA[-1.0]]></snapshot-initial-value>
			</entry>
		</component>

		<component name="Depth" type="transport&#45;begin">
			<id>blk-transport</id>
		</component>

		<component name="Soil total" type="index-operation" index-lists="il-nuc">
			<id>blk-iop</id>
			<unit>Bq</unit>
			<operation><![CDATA[Sum]]></operation>
			<entry type="expression">
				<equation><![CDATA[blk-soil]]></equation>
			</entry>
		</component>

		<component name="Everywhere" type="aggregate" index-lists="il-nuc,il-obj">
			<id>blk-agg</id>
			<operation><![CDATA[MAX]]></operation>
			<entry type="expression">
				<equation><![CDATA[blk-soil+blk-deep]]></equation>
			</entry>
		</component>

		<component name="Orphan sum" type="index-operation" index-lists="il-nuc">
			<id>blk-iop-orphan</id>
			<operation><![CDATA[SUM]]></operation>
			<entry type="expression">
				<equation><![CDATA[blk-transport]]></equation>
			</entry>
		</component>

		<connection name="Leaching" type="transfer" source="blk-soil" target="blk-deep"
		            index-lists="il-nuc,il-obj">
			<id>blk-leach</id>
			<unit>1/year</unit>
			<entry type="transfer">
				<transfer-equation><![CDATA[k_leach]]></transfer-equation>
				<multiply-with-donor>true</multiply-with-donor>
			</entry>
		</connection>

		<connection name="Outflow" type="transfer" source="blk-deep"
		            index-lists="il-nuc,il-obj">
			<id>blk-out</id>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.001]]></transfer-equation>
				<multiply-with-donor>true</multiply-with-donor>
			</entry>
		</connection>
	</block-model>

	<simulation-settings>
		<start-time>0.0</start-time>
		<end-time>1000.0</end-time>
		<time-unit>year</time-unit>
		<java-solver>java&#45;ode15s</java-solver>
		<rel-error-tolerance>1.0E-7</rel-error-tolerance>
		<abs-error-tolerance>1.0E-12</abs-error-tolerance>
		<simulation-type>DETERMINISTIC</simulation-type>
	</simulation-settings>
</data-model>`;

export const VIEWS_XML = '<?xml version="1.0"?><presentation-model></presentation-model>';

/**
 * A second fixture built from what real .eco files turned out to contain:
 *
 *  - index ids are scoped to their list, so two lists both hold an index
 *    with id "H" (this is why entry keys must resolve per block dimension)
 *  - `transfer` defaults to multiply-with-donor FALSE, `transfer-coefficient`
 *    to TRUE (BlockXMLHandler)
 *  - source and sink are components that transfers attach to
 *  - two blocks in different sub-systems may share a name
 *  - hyphens in type attributes are written as &#45;
 */
export const REAL_SHAPES_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Real shapes"/>
	<index-list-model>
		<index-list name="Elements">
			<id>Elements</id>
			<index name="H" enabled="true"><id>H</id></index>
			<index name="Nb" enabled="true"><id>Nb</id></index>
		</index-list>
		<index-list name="Species">
			<id>Species</id>
			<index name="H" enabled="true"><id>H</id></index>
			<index name="Nb-ind" enabled="true"><id>Nb</id></index>
		</index-list>
	</index-list-model>
	<block-model>
		<component name="Boundary" type="source"><id>Src</id></component>
		<component name="Drain" type="sink"><id>Snk</id></component>

		<component name="Water" type="compartment" index-lists="Elements">
			<id>NF&#46;Water</id>
			<sub-system>NF</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[1]]></initial-condition></entry>
		</component>

		<component name="Water" type="compartment" index-lists="Elements">
			<id>FF&#46;Water</id>
			<sub-system>FF</sub-system>
			<!-- Enough inventory that the constant outflow below stays physical. -->
			<entry type="compartment"><initial-condition><![CDATA[1000]]></initial-condition></entry>
		</component>

		<component name="k" type="parameter" index-lists="Elements">
			<id>k</id>
			<entry type="parameter"><value>0.1</value></entry>
			<entry type="parameter" index="Nb"><value>0.25</value></entry>
		</component>

		<component name="Inflow" type="parameter"><id>Inflow</id>
			<entry type="parameter"><value>3</value></entry>
		</component>

		<connection name="Feed" type="transfer" source="Src" target="NF&#46;Water"
		            index-lists="Elements">
			<id>Feed</id>
			<entry type="transfer"><transfer-equation><![CDATA[Inflow]]></transfer-equation></entry>
		</connection>

		<connection name="Move" type="transfer&#45;coefficient" source="NF&#46;Water"
		            target="FF&#46;Water" index-lists="Elements">
			<id>Move</id>
			<entry type="transfer"><transfer-equation><![CDATA[k]]></transfer-equation></entry>
		</connection>

		<connection name="Leak" type="transfer" source="FF&#46;Water" target="Snk"
		            index-lists="Elements">
			<id>Leak</id>
			<entry type="transfer"><transfer-equation><![CDATA[Inflow]]></transfer-equation></entry>
		</connection>

		<connection name="Watches" type="influence" source="k" target="FF&#46;Water">
			<id>Watches</id>
		</connection>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time>
		<end-time>10.0</end-time>
		<time-unit>year</time-unit>
		<java-solver>java-ode45</java-solver>
	</simulation-settings>
</data-model>`;

/** The same document as UTF-16BE with a BOM, as Ecolego 5 wrote XML. */
export function toUtf16BE(text) {
	const out = new Uint8Array(2 + text.length * 2);
	out[0] = 0xfe; out[1] = 0xff;
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		out[2 + i * 2] = c >> 8;
		out[3 + i * 2] = c & 0xff;
	}
	return out;
}

/** An Ecolego 4/5 <sheet> document, which the importer must recognise and refuse. */
export const SHEET_XML = `<?xml version="1.0" encoding="UTF-16" standalone="yes"?>
<sheet><cell-size><width>96</width></cell-size>
<simulation-model><simulation-model-name>Sheet</simulation-model-name></simulation-model>
</sheet>`;

/**
 * A transport sub-system as `HierarchyModelXMLPersistence` and
 * `BlockModelXMLPersistence` write one: `type="transport"` on the sub-system,
 * and the five block types -- `transport-begin`, `transport-end`,
 * `transport-number`, `transport-element-counter`, `transport-operation` --
 * for its parts. An operation with one `<argument>` is read at a point.
 */
export const TRANSPORT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Transport import"/>
	<material-model/>
	<index-list-model/>
	<hierarchy-model>
		<sub-system-block name="Model"><id>root</id></sub-system-block>
		<sub-system-block name="Soil column" type="transport">
			<id>ss-col</id><sub-system>root</sub-system>
		</sub-system-block>
	</hierarchy-model>
	<block-model>
		<component name="Lake" type="compartment">
			<id>blk-lake</id><unit>Bq</unit>
			<entry type="compartment"><initial-condition><![CDATA[100]]></initial-condition></entry>
		</component>
		<component name="Begin" type="transport-begin">
			<id>blk-begin</id><sub-system>ss-col</sub-system><unit>Bq</unit>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="End" type="transport-end">
			<id>blk-end</id><sub-system>ss-col</sub-system><unit>Bq</unit>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="N" type="transport-number">
			<id>blk-n</id><sub-system>ss-col</sub-system>
			<evaluation-mode>SIMULATION</evaluation-mode>
			<entry type="expression"><equation><![CDATA[3]]></equation></entry>
		</component>
		<component name="i" type="transport-element-counter">
			<id>blk-i</id><sub-system>ss-col</sub-system>
		</component>
		<component name="Total" type="transport-operation">
			<id>blk-tot</id><sub-system>ss-col</sub-system>
			<operation><![CDATA[SUM]]></operation>
		</component>
		<component name="At" type="transport-operation">
			<id>blk-at</id><sub-system>ss-col</sub-system>
			<operation><![CDATA[MEAN]]></operation>
			<argument><argument-key>point</argument-key><argument-name>Point</argument-name></argument>
		</component>
		<component name="Halfway" type="expression">
			<id>blk-half</id>
			<entry type="expression"><equation><![CDATA[blk-at(0.5)]]></equation></entry>
		</component>
		<connection name="Feed" type="transfer" source="blk-lake" target="blk-begin">
			<id>blk-feed</id>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.1]]></transfer-equation>
				<multiply-with-donor>true</multiply-with-donor>
			</entry>
		</connection>
		<connection name="Down" type="transfer" source="blk-begin" target="blk-end">
			<id>blk-down</id><sub-system>ss-col</sub-system>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.2 * blk-i]]></transfer-equation>
				<multiply-with-donor>true</multiply-with-donor>
			</entry>
		</connection>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>10.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode45</java-solver>
		<rel-error-tolerance>1.0E-8</rel-error-tolerance>
		<abs-error-tolerance>1.0E-12</abs-error-tolerance>
	</simulation-settings>
</data-model>`;

/**
 * General variables as the real files carry them: a block that stands in for
 * another, its pick written as the entry's equation -- the chosen block's id --
 * and the blocks it may stand for listed by id. The chosen block's unit is
 * copied onto the entry (Ecolego 5) or the block (Ecolego 6, which also names
 * a block in its own sub-system by its bare name). Then the oldest spelling,
 * `select`, which gives the pick and the list by GUID; a pick of its own at
 * one index; and a general variable with nothing picked.
 */
export const GENERAL_VARIABLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="General variables"/>
	<index-list-model>
		<index-list name="Crops">
			<id>Crops</id>
			<index name="Grass" enabled="true"><id>Grass</id></index>
			<index name="Wheat" enabled="true"><id>Wheat</id></index>
		</index-list>
	</index-list-model>
	<hierarchy-model>
		<sub-system-block name="Bio"><id>Bio</id></sub-system-block>
	</hierarchy-model>
	<block-model>
		<component name="Conc&#95;par" type="parameter" dimension="1" index-lists="Crops">
			<id>Bio&#46;Conc&#95;par</id><sub-system>Bio</sub-system>
			<unit><![CDATA[Bq/m^3]]></unit>
			<guid><![CDATA[G-PAR]]></guid>
			<entry type="parameter"><value><![CDATA[2.0]]></value></entry>
			<entry type="parameter" index="Grass"><value><![CDATA[5.0]]></value></entry>
		</component>
		<component name="Conc&#95;calc" type="expression" dimension="1" index-lists="Crops">
			<id>Bio&#46;Conc&#95;calc</id><sub-system>Bio</sub-system>
			<unit><![CDATA[Bq/m^3]]></unit>
			<guid><![CDATA[G-CALC]]></guid>
			<evaluation-mode>AUTO</evaluation-mode>
			<entry type="expression"><equation><![CDATA[3]]></equation></entry>
		</component>
		<component name="Conc" type="general&#45;variable" dimension="1" index-lists="Crops">
			<id>Bio&#46;Conc</id><sub-system>Bio</sub-system>
			<available-objects>
				<available-object id="Bio&#46;Conc&#95;calc"/>
				<available-object id="Bio&#46;Conc&#95;par"/>
			</available-objects>
			<entry type="expression">
				<entry-unit><![CDATA[kg]]></entry-unit>
				<equation><![CDATA[Bio.Conc_par]]></equation>
			</entry>
		</component>
		<component name="Dose" type="expression" dimension="1" index-lists="Crops">
			<id>Bio&#46;Dose</id><sub-system>Bio</sub-system>
			<evaluation-mode>AUTO</evaluation-mode>
			<entry type="expression"><equation><![CDATA[Conc * 2]]></equation></entry>
		</component>
		<component name="Picked" type="general&#45;variable" dimension="1" index-lists="Crops">
			<id>Bio&#46;Picked</id><sub-system>Bio</sub-system>
			<unit><![CDATA[Bq/m^3]]></unit>
			<available-objects>
				<available-object id="Bio&#46;Conc&#95;calc"/>
			</available-objects>
			<entry type="expression">
				<entry-unit><![CDATA[Bq/m^3]]></entry-unit>
				<equation><![CDATA[Conc_calc]]></equation>
			</entry>
		</component>
		<component name="Deep soil" type="parameter" dimension="0">
			<id>Deep soil</id><unit><![CDATA[m]]></unit>
			<entry type="parameter"><value><![CDATA[4.0]]></value></entry>
		</component>
		<component name="Depth" type="general&#45;variable" dimension="0">
			<id>Depth</id>
			<available-objects><available-object id="Deep soil"/></available-objects>
			<entry type="expression"><equation><![CDATA[Deep soil]]></equation></entry>
		</component>
		<component name="Old" type="select" dimension="1" index-lists="Crops">
			<id>Old</id>
			<selected-object-guid guid="G-PAR"/>
			<available-object-guid guid="G-PAR"/>
			<available-object-guid guid="G-CALC"/>
		</component>
		<component name="Each" type="general&#45;variable" dimension="1" index-lists="Crops">
			<id>Bio&#46;Each</id><sub-system>Bio</sub-system>
			<available-objects>
				<available-object id="Bio&#46;Conc&#95;calc"/>
				<available-object id="Bio&#46;Conc&#95;par"/>
			</available-objects>
			<entry type="expression"><equation><![CDATA[Bio.Conc_calc]]></equation></entry>
			<entry type="expression" index="Wheat"><equation><![CDATA[Bio.Conc_par]]></equation></entry>
		</component>
		<component name="Unset" type="general&#45;variable" dimension="0">
			<id>Unset</id>
		</component>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>1.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode45</java-solver>
	</simulation-settings>
</data-model>`;

/**
 * Discrete transfers: transfers with a transfer event, which move what their
 * equation says all at once whenever the event fires, and nothing in between.
 * A lake drains at 0.1 a year and empties into the soil when its volume, 20
 * less the time, comes down to nothing -- the one shape the real models here
 * use -- beside three that an event of this tool's cannot say: an amount
 * rather than a share, a share that differs between nuclides, and an event
 * that is indexed. Both ends of every transfer are on the nuclides.
 */
export const TRANSFER_EVENT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Transfer events"/>
	<index-list-model>
		<index-list name="Nuclides">
			<id>Nuclides</id>
			<index name="Cs&#45;137" enabled="true"><id>Cs&#45;137</id></index>
			<index name="I&#45;129" enabled="true"><id>I&#45;129</id></index>
		</index-list>
	</index-list-model>
	<hierarchy-model>
		<sub-system-block name="Lake_1"><id>Lake_1</id></sub-system-block>
	</hierarchy-model>
	<block-model>
		<component name="Out" type="sink"><id>Out</id></component>
		<component name="Lake" type="compartment" dimension="1" index-lists="Nuclides">
			<id>Lake_1&#46;Lake</id><sub-system>Lake_1</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[1000]]></initial-condition></entry>
		</component>
		<component name="Soil" type="compartment" dimension="1" index-lists="Nuclides">
			<id>Soil</id>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Deep" type="compartment" dimension="1" index-lists="Nuclides">
			<id>Deep</id>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="V" type="expression" dimension="0">
			<id>Lake_1&#46;V</id><sub-system>Lake_1</sub-system>
			<entry type="expression"><equation><![CDATA[max(20.0-time,0.0)]]></equation></entry>
		</component>
		<component name="Gone" type="discrete&#45;event" dimension="0">
			<id>Lake_1&#46;Gone</id><sub-system>Lake_1</sub-system>
			<entry type="discrete&#45;event">
				<first-expression><![CDATA[0.0]]></first-expression>
				<second-expression><![CDATA[V]]></second-expression>
				<direction><![CDATA[RIGHT]]></direction>
			</entry>
		</component>
		<component name="Each" type="discrete&#45;event" dimension="1" index-lists="Nuclides">
			<id>Each</id>
			<entry type="discrete&#45;event">
				<first-expression><![CDATA[time]]></first-expression>
				<second-expression><![CDATA[30.0]]></second-expression>
				<direction><![CDATA[RIGHT]]></direction>
			</entry>
		</component>
		<connection name="Outflow" type="transfer" source="Lake_1&#46;Lake" target="Out" dimension="1" index-lists="Nuclides">
			<id>Lake_1&#46;Outflow</id><sub-system>Lake_1</sub-system>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.1]]></transfer-equation>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
		</connection>
		<connection name="Disappearing" type="transfer" source="Lake_1&#46;Lake" target="Soil" dimension="1" index-lists="Nuclides">
			<id>Lake_1&#46;Disappearing</id><sub-system>Lake_1</sub-system>
			<property name="comment" type="string"><![CDATA[The lake's activity goes to the soil as the lake disappears.]]></property>
			<entry type="transfer">
				<entry-unit><![CDATA[unitless]]></entry-unit>
				<transfer-equation><![CDATA[1.0]]></transfer-equation>
				<transfer-event><![CDATA[Gone]]></transfer-event>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
		</connection>
		<connection name="Amount" type="transfer" source="Lake_1&#46;Lake" target="Deep" dimension="1" index-lists="Nuclides">
			<id>Lake_1&#46;Amount</id><sub-system>Lake_1</sub-system>
			<entry type="transfer">
				<transfer-equation><![CDATA[5.0]]></transfer-equation>
				<transfer-event><![CDATA[Gone]]></transfer-event>
				<multiply-with-donor><![CDATA[false]]></multiply-with-donor>
			</entry>
		</connection>
		<connection name="Uneven" type="transfer" source="Lake_1&#46;Lake" target="Deep" dimension="1" index-lists="Nuclides">
			<id>Lake_1&#46;Uneven</id><sub-system>Lake_1</sub-system>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.5]]></transfer-equation>
				<transfer-event><![CDATA[Gone]]></transfer-event>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
			<entry type="transfer" index="I&#45;129">
				<transfer-equation><![CDATA[0.25]]></transfer-equation>
			</entry>
		</connection>
		<connection name="Indexed" type="transfer" source="Lake_1&#46;Lake" target="Deep" dimension="1" index-lists="Nuclides">
			<id>Lake_1&#46;Indexed</id><sub-system>Lake_1</sub-system>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.5]]></transfer-equation>
				<transfer-event><![CDATA[Each]]></transfer-event>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
		</connection>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>40.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode15s</java-solver>
	</simulation-settings>
</data-model>`;

/**
 * Block colours, as Ecolego writes them: Java's packed RGB, alpha in the top
 * byte -- a `color` property in Ecolego 6, a `<color>` element before it --
 * with a `color-visible` switch beside it.
 *
 * Kept: Red (#ff0000), Off (#404040, switched off), Near.Pond (#ffafaf, the
 * element, its switch in capitals), k (#0000ff, the element with white space
 * round it), Spare (#ff8000: an empty property, so the element, with a plus
 * sign and no alpha), Near.Grey (#c0c0c0, a block with no id), Twice (#ff6699,
 * a function), Choice (#ffff00, a general variable), Flow (#0000ff), Near.Out
 * and the half it is made in two for (#ffff00), and Dump (#00ff00), the
 * discrete transfer that comes in as an event.
 *
 * Not kept: Plain (its type's own green), Unfilled (switched off), Big (past a
 * Java int), Hex (not a number Java reads), Near.Dim (a switch that is not
 * `true`), Level and Empty (their types' own), Leak (the green Ecolego 4 and 5
 * gave a transfer coefficient), and the source and the sink, which are no
 * blocks here.
 */
export const COLOUR_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Colours"/>
	<index-list-model>
		<index-list name="Objects">
			<id>Objects</id>
			<index name="A" enabled="true"><id>A</id></index>
			<index name="B" enabled="true"><id>B</id></index>
		</index-list>
	</index-list-model>
	<hierarchy-model>
		<sub-system-block name="Near"><id>Near</id></sub-system-block>
	</hierarchy-model>
	<block-model>
		<component name="Src" type="source"><id>Src</id>
			<property name="color" type="color">-16711681</property>
		</component>
		<component name="Sink" type="sink"><id>Sink</id>
			<property name="color" type="color">-16192</property>
		</component>
		<component name="Red" type="compartment" dimension="0">
			<id>Red</id>
			<property name="color" type="color">-65536</property>
			<property name="color-visible" type="boolean">true</property>
			<entry type="compartment"><initial-condition><![CDATA[1]]></initial-condition></entry>
		</component>
		<component name="Plain" type="compartment" dimension="0">
			<id>Plain</id>
			<property name="color" type="color">-4128832</property>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Unfilled" type="compartment" dimension="0">
			<id>Unfilled</id>
			<property name="color" type="color">-65536</property>
			<property name="color-visible" type="boolean">false</property>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Off" type="compartment" dimension="0">
			<id>Off</id><enabled>false</enabled>
			<property name="color" type="color">-12566464</property>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Pond" type="compartment" dimension="1" index-lists="Objects">
			<id>Near&#46;Pond</id><sub-system>Near</sub-system>
			<color>-20561</color><color-visible>TRUE</color-visible>
			<entry type="compartment"><initial-condition><![CDATA[100]]></initial-condition></entry>
		</component>
		<component name="k" type="parameter" dimension="0">
			<id>k</id>
			<color> -16776961 </color>
			<entry type="parameter"><value><![CDATA[0.5]]></value></entry>
		</component>
		<component name="Spare" type="parameter" dimension="0">
			<id>Spare</id>
			<property name="color" type="color"></property>
			<color>+16744448</color>
			<entry type="parameter"><value><![CDATA[1.0]]></value></entry>
		</component>
		<component name="Big" type="parameter" dimension="0">
			<id>Big</id>
			<property name="color" type="color">2147483648</property>
			<entry type="parameter"><value><![CDATA[2.0]]></value></entry>
		</component>
		<component name="Hex" type="parameter" dimension="0">
			<id>Hex</id>
			<property name="color" type="color">#ff0000</property>
			<entry type="parameter"><value><![CDATA[3.0]]></value></entry>
		</component>
		<component name="Dim" type="expression" dimension="0">
			<id>Near&#46;Dim</id><sub-system>Near</sub-system>
			<property name="color" type="color">-4144960</property>
			<property name="color-visible" type="boolean">1</property>
			<entry type="expression"><equation><![CDATA[2]]></equation></entry>
		</component>
		<component name="Grey" type="expression" dimension="0">
			<sub-system>Near</sub-system>
			<property name="color" type="color">-4144960</property>
			<entry type="expression"><equation><![CDATA[k * 2]]></equation></entry>
		</component>
		<component name="Twice" type="expression" dimension="0">
			<id>Twice</id>
			<property name="color" type="color">-39271</property>
			<argument><argument-key>x</argument-key></argument>
			<entry type="expression"><equation><![CDATA[2 * x]]></equation></entry>
		</component>
		<component name="Level" type="lookup&#45;table" dimension="0">
			<id>Level</id>
			<property name="color" type="color">-4128896</property>
			<lookup-option><![CDATA[Use Input Below]]></lookup-option>
			<lookup-cyclic>false</lookup-cyclic>
			<entry type="lookup&#45;table">
				<lookup-table-time-points><![CDATA[[0.0, 10.0]]]></lookup-table-time-points>
				<lookup-table-values><![CDATA[[1.0, 2.0]]]></lookup-table-values>
			</entry>
		</component>
		<component name="Choice" type="general&#45;variable" dimension="0">
			<id>Choice</id>
			<property name="color" type="color">-256</property>
			<available-objects><available-object id="k"/></available-objects>
			<entry type="expression"><equation><![CDATA[k]]></equation></entry>
		</component>
		<component name="Empty" type="discrete&#45;event" dimension="0">
			<id>Empty</id>
			<property name="color" type="color">-4161408</property>
			<entry type="discrete&#45;event">
				<first-expression><![CDATA[time]]></first-expression>
				<second-expression><![CDATA[5.0]]></second-expression>
				<direction><![CDATA[RIGHT]]></direction>
			</entry>
		</component>
		<connection name="Flow" type="transfer" source="Red" target="Plain" dimension="0">
			<id>Flow</id>
			<property name="color" type="color">-16776961</property>
			<entry type="transfer">
				<transfer-equation><![CDATA[k]]></transfer-equation>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
		</connection>
		<connection name="Leak" type="transfer&#45;coefficient" source="Plain" target="Unfilled" dimension="0">
			<id>Leak</id>
			<color>-8323200</color>
			<entry type="transfer"><transfer-equation><![CDATA[0.1]]></transfer-equation></entry>
		</connection>
		<connection name="Out" type="transfer" source="Near&#46;Pond" target="Sink" dimension="1" index-lists="Objects">
			<id>Near&#46;Out</id><sub-system>Near</sub-system>
			<property name="color" type="color">-256</property>
			<entry type="transfer">
				<transfer-equation><![CDATA[0.1]]></transfer-equation>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
			<entry type="transfer" index="B">
				<transfer-equation><![CDATA[2.0]]></transfer-equation>
				<multiply-with-donor><![CDATA[false]]></multiply-with-donor>
			</entry>
		</connection>
		<connection name="Dump" type="transfer" source="Red" target="Unfilled" dimension="0">
			<id>Dump</id>
			<property name="color" type="color">-16711936</property>
			<entry type="transfer">
				<transfer-equation><![CDATA[1.0]]></transfer-equation>
				<transfer-event><![CDATA[Empty]]></transfer-event>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
		</connection>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>10.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode15s</java-solver>
	</simulation-settings>
</data-model>`;

// ---------------------------------------------------------------------------
// Groups (../src/domain/groups.js): a `type="group"` sub-system, which is no
// namespace -- its blocks' ids are the sub-system's around it -- nested in
// another, holding a sub-system, a transfer, a source's transfer and a
// discrete one; two of one name in one sub-system; one named with a space.

export const GROUP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Grouped"/>
	<hierarchy-model>
		<sub-system-block></sub-system-block>
		<sub-system-block name="Near"><id>Near</id></sub-system-block>
		<sub-system-block name="Wells" type="group"><id>Near&#46;Wells</id><sub-system>Near</sub-system></sub-system-block>
		<sub-system-block name="Deep wells" type="group"><id>Near&#46;Deep_wells</id><sub-system>Near&#46;Wells</sub-system></sub-system-block>
		<sub-system-block name="Farm"><id>Near&#46;Farm</id><sub-system>Near&#46;Wells</sub-system></sub-system-block>
		<sub-system-block name="Inputs" type="group"><id>Inputs</id></sub-system-block>
		<sub-system-block name="Inputs" type="group"><id>Inputs2</id></sub-system-block>
		<sub-system-block name="Empty" type="group"><id>Near&#46;Empty</id><sub-system>Near</sub-system></sub-system-block>
	</hierarchy-model>
	<block-model>
		<component name="Src" type="source"><id>Src</id></component>
		<component name="Pond" type="compartment" dimension="0">
			<id>Near&#46;Pond</id><sub-system>Near&#46;Wells</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[1]]></initial-condition></entry>
		</component>
		<component name="Bore" type="compartment" dimension="0">
			<id>Near&#46;Bore</id><sub-system>Near&#46;Deep_wells</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Loose" type="compartment" dimension="0">
			<id>Near&#46;Loose</id><sub-system>Near</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Soil" type="compartment" dimension="0">
			<id>Near&#46;Farm&#46;Soil</id><sub-system>Near&#46;Farm</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="k" type="parameter" dimension="0">
			<id>k</id><sub-system>Inputs</sub-system>
			<entry type="parameter"><value><![CDATA[0.5]]></value></entry>
		</component>
		<component name="j" type="parameter" dimension="0">
			<id>j</id><sub-system>Inputs2</sub-system>
			<entry type="parameter"><value><![CDATA[0.1]]></value></entry>
		</component>
		<component name="Tick" type="discrete&#45;event" dimension="0">
			<id>Near&#46;Tick</id><sub-system>Near</sub-system>
			<entry type="discrete&#45;event">
				<first-expression><![CDATA[time]]></first-expression>
				<second-expression><![CDATA[5.0]]></second-expression>
				<direction><![CDATA[RIGHT]]></direction>
			</entry>
		</component>
		<connection name="Seep" type="transfer" source="Near&#46;Pond" target="Near&#46;Bore" dimension="0">
			<id>Near&#46;Seep</id><sub-system>Near&#46;Wells</sub-system>
			<entry type="transfer"><transfer-equation><![CDATA[k]]></transfer-equation></entry>
		</connection>
		<connection name="Feed" type="transfer" source="Src" target="Near&#46;Pond" dimension="0">
			<id>Feed</id><sub-system>Near&#46;Wells</sub-system>
			<entry type="transfer"><transfer-equation><![CDATA[1]]></transfer-equation><multiply-with-donor><![CDATA[false]]></multiply-with-donor></entry>
		</connection>
		<connection name="Dump" type="transfer" source="Near&#46;Pond" target="Near&#46;Loose" dimension="0">
			<id>Near&#46;Dump</id><sub-system>Near&#46;Deep_wells</sub-system>
			<entry type="transfer">
				<transfer-equation><![CDATA[1.0]]></transfer-equation>
				<transfer-event><![CDATA[Tick]]></transfer-event>
				<multiply-with-donor><![CDATA[true]]></multiply-with-donor>
			</entry>
		</connection>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>10.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode15s</java-solver>
	</simulation-settings>
</data-model>`;

/**
 * Sub-systems in colours, as `blockColour` reads a block's: one picked (red,
 * and shown), one in a plain sub-system's own grey, one in a group's lighter
 * grey -- what a group made into a sub-system keeps -- one with its colour
 * switched off, one in Ecolego 5's `<color>` element, one whose colour is not
 * a number Java reads, an external one in its own pale blue, and a transport in
 * a dark grey of its author's. A group in a colour of its own, holding one
 * sub-system in a colour and one in the plain grey, so that a layout entry says
 * both its group and its colour; and two groups in the greys a group has of its
 * own accord, its own and the plain one a sub-system made into a group keeps.
 * The transport is a whole
 * one, fed from a compartment in the group and draining into another, so the
 * model builds, runs and can be written out again.
 */
export const SYSTEM_COLOUR_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Coloured sub-systems"/>
	<hierarchy-model>
		<sub-system-block></sub-system-block>
		<sub-system-block name="Near"><id>Near</id>
			<property name="color" type="color">-65536</property>
			<property name="color-visible" type="boolean">true</property>
		</sub-system-block>
		<sub-system-block name="Far"><id>Far</id>
			<property name="color" type="color">-4144960</property>
		</sub-system-block>
		<sub-system-block name="Wells" type="group"><id>Near&#46;Wells</id><sub-system>Near</sub-system>
			<property name="color" type="color">-16711936</property>
		</sub-system-block>
		<sub-system-block name="Farm"><id>Near&#46;Farm</id><sub-system>Near&#46;Wells</sub-system>
			<property name="color" type="color">-16776961</property>
		</sub-system-block>
		<sub-system-block name="Shed"><id>Near&#46;Shed</id><sub-system>Near&#46;Wells</sub-system>
			<property name="color" type="color">-4144960</property>
		</sub-system-block>
		<sub-system-block name="Was a group"><id>Was_a_group</id>
			<property name="color" type="color">-2039584</property>
		</sub-system-block>
		<sub-system-block name="Unfilled"><id>Unfilled</id>
			<property name="color" type="color">-65536</property>
			<property name="color-visible" type="boolean">false</property>
		</sub-system-block>
		<sub-system-block name="Old"><id>Old</id><color>-20561</color><color-visible>TRUE</color-visible></sub-system-block>
		<sub-system-block name="Hex"><id>Hex</id><property name="color" type="color">#00ff00</property></sub-system-block>
		<sub-system-block name="Library" type="external"><id>Library</id>
			<property name="color" type="color">-4136705</property>
		</sub-system-block>
		<sub-system-block name="Chain" type="transport"><id>Chain</id>
			<property name="color" type="color">-12566464</property>
		</sub-system-block>
		<sub-system-block name="Plain group" type="group"><id>Plain_group</id>
			<property name="color" type="color">-2039584</property>
		</sub-system-block>
		<sub-system-block name="Was a sub-system" type="group"><id>Was_a_sub_system</id>
			<property name="color" type="color">-4144960</property>
		</sub-system-block>
	</hierarchy-model>
	<block-model>
		<component name="Lake" type="compartment" dimension="0">
			<id>Near&#46;Lake</id><sub-system>Near</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[100]]></initial-condition></entry>
		</component>
		<component name="Soil" type="compartment" dimension="0">
			<id>Near&#46;Farm&#46;Soil</id><sub-system>Near&#46;Farm</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Sea" type="compartment" dimension="0">
			<id>Far&#46;Sea</id><sub-system>Far</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="Begin" type="transport&#45;begin" dimension="0">
			<id>Chain&#46;Begin</id><sub-system>Chain</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="End" type="transport&#45;end" dimension="0">
			<id>Chain&#46;End</id><sub-system>Chain</sub-system>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<component name="N" type="transport&#45;number" dimension="0">
			<id>Chain&#46;N</id><sub-system>Chain</sub-system>
			<entry type="expression"><equation><![CDATA[3]]></equation></entry>
		</component>
		<component name="i" type="transport&#45;element&#45;counter" dimension="0">
			<id>Chain&#46;i</id><sub-system>Chain</sub-system>
		</component>
		<connection name="Seep" type="transfer" source="Near&#46;Lake" target="Near&#46;Farm&#46;Soil" dimension="0">
			<id>Near&#46;Seep</id><sub-system>Near</sub-system>
			<entry type="transfer"><transfer-equation><![CDATA[0.1]]></transfer-equation><multiply-with-donor><![CDATA[true]]></multiply-with-donor></entry>
		</connection>
		<connection name="Feed" type="transfer" source="Near&#46;Farm&#46;Soil" target="Chain&#46;Begin" dimension="0">
			<id>Near&#46;Farm&#46;Feed</id><sub-system>Near&#46;Farm</sub-system>
			<entry type="transfer"><transfer-equation><![CDATA[0.2]]></transfer-equation><multiply-with-donor><![CDATA[true]]></multiply-with-donor></entry>
		</connection>
		<connection name="Down" type="transfer" source="Chain&#46;Begin" target="Chain&#46;End" dimension="0">
			<id>Chain&#46;Down</id><sub-system>Chain</sub-system>
			<entry type="transfer"><transfer-equation><![CDATA[0.3]]></transfer-equation><multiply-with-donor><![CDATA[true]]></multiply-with-donor></entry>
		</connection>
		<connection name="Out" type="transfer" source="Chain&#46;End" target="Far&#46;Sea" dimension="0">
			<id>Chain&#46;Out</id><sub-system>Chain</sub-system>
			<entry type="transfer"><transfer-equation><![CDATA[0.4]]></transfer-equation><multiply-with-donor><![CDATA[true]]></multiply-with-donor></entry>
		</connection>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>10.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode45</java-solver>
	</simulation-settings>
</data-model>`;

/**
 * A model as Ecolego 4 wrote one, made up for these tests. An index has a
 * name and no `<id>`, and entries and mapping pairs name indices by those
 * names; a lookup table's time points come once, ahead of its entries; and
 * the parameters sit apart from the other blocks, as the `<parameter>`
 * elements of a `<parameter-model>` after the block model.
 * `ecolego6Spelling` writes the same model as Ecolego 6 would.
 */
export const ECOLEGO4_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<data-model>
	<project-properties name="model">
		<comment><![CDATA[Created at Mon Mar 01 10:00:00 CET 2010]]></comment>
	</project-properties>
	<material-model>
		<nuclide name="Cs&#45;137">
			<id>Cs&#45;137</id>
			<half-life>${30.08 * YEAR_S}</half-life>
			<z>55</z><a>137</a>
		</nuclide>
		<nuclide name="Sr&#45;90">
			<id>Sr&#45;90</id>
			<half-life>${28.79 * YEAR_S}</half-life>
			<z>38</z><a>90</a>
		</nuclide>
	</material-model>
	<hierarchy-model>
		<sub-system-block>
			<enabled>true</enabled>
		</sub-system-block>
		<sub-system-block name="Field">
			<id>Field</id>
			<sub-system/>
		</sub-system-block>
	</hierarchy-model>
	<index-list-model>
		<index-list name="Materials">
			<id>Materials</id>
			<index name="Cs&#45;137" enabled="true"/>
			<index name="Sr&#45;90" enabled="true"/>
		</index-list>
		<index-list name="Elements">
			<id>Elements</id>
			<index name="Cs" enabled="true"/>
			<index name="Sr" enabled="true"/>
			<mapping to="Materials">
				<map from="Cs" to="Cs&#45;137"/>
				<map from="Sr" to="Sr&#45;90"/>
			</mapping>
		</index-list>
		<index-list name="Seasons">
			<id>Seasons</id>
			<index name="Summer" enabled="true"/>
			<index name="Winter" enabled="false"/>
		</index-list>
	</index-list-model>
	<nuclide-decay-model>
	</nuclide-decay-model>
	<block-model>
		<component name="Soil" type="compartment" dimension="1" index-lists="Materials">
			<id>Field&#46;Soil</id>
			<sub-system>Field</sub-system>
			<unit><![CDATA[Bq]]></unit>
			<entry type="compartment">
				<initial-condition><![CDATA[0.0]]></initial-condition>
			</entry>
			<entry type="compartment" index="Cs&#45;137">
				<initial-condition><![CDATA[1000.0]]></initial-condition>
			</entry>
			<entry type="compartment" index="Sr&#45;90">
				<initial-condition><![CDATA[400.0]]></initial-condition>
			</entry>
		</component>
		<component name="Sink1" type="sink">
			<id>Field&#46;Sink1</id>
			<sub-system>Field</sub-system>
		</component>
		<component name="Area" type="lookup&#45;table" dimension="0">
			<id>Field&#46;Area</id>
			<sub-system>Field</sub-system>
			<unit><![CDATA[m^2]]></unit>
			<lookup-option><![CDATA[Interpolation-Use End Values]]></lookup-option>
			<lookup-cyclic>false</lookup-cyclic>
			<lookup-table-time-points><![CDATA[[0.0, 50.0, 100.0, -50.0]]]></lookup-table-time-points>
			<entry type="lookup&#45;table">
				<lookup-table-values><![CDATA[[100.0, 150.0, 200.0, 100.0]]]></lookup-table-values>
			</entry>
		</component>
		<component name="Growth" type="lookup&#45;table" dimension="1" index-lists="Seasons">
			<id>Field&#46;Growth</id>
			<sub-system>Field</sub-system>
			<lookup-option><![CDATA[Interpolation-Use End Values]]></lookup-option>
			<lookup-cyclic>false</lookup-cyclic>
			<lookup-table-time-points><![CDATA[[0.0, 100.0]]]></lookup-table-time-points>
			<entry type="lookup&#45;table">
				<lookup-table-values><![CDATA[[1.0, 1.0]]]></lookup-table-values>
			</entry>
			<entry type="lookup&#45;table" index="Summer">
				<lookup-table-values><![CDATA[[2.0, 3.0]]]></lookup-table-values>
			</entry>
			<entry type="lookup&#45;table" index="Winter">
				<lookup-table-values><![CDATA[[0.5, 0.25]]]></lookup-table-values>
			</entry>
		</component>
		<component name="Dose" type="expression" dimension="1" index-lists="Materials">
			<id>Dose</id>
			<sub-system/>
			<unit><![CDATA[Sv/year]]></unit>
			<entry type="expression">
				<equation><![CDATA[Field.Soil * dcf / Field.Area]]></equation>
			</entry>
		</component>
		<connection name="Leach" type="transfer&#45;coefficient" source="Field&#46;Soil" target="Field&#46;Sink1" dimension="1" index-lists="Materials">
			<id>Field&#46;Leach</id>
			<sub-system>Field</sub-system>
			<unit><![CDATA[year^-1]]></unit>
			<entry type="expression">
				<equation><![CDATA[runoff / (depth * (1.0 + kd * dens))]]></equation>
			</entry>
		</connection>
	</block-model>
	<parameter-model>
		<parameter name="runoff" dimension="0">
			<id>runoff</id>
			<sub-system/>
			<unit><![CDATA[m/year]]></unit>
			<entry type="parameter">
				<entry-unit><![CDATA[m/year]]></entry-unit>
				<value><![CDATA[0.3]]></value>
				<pdf function="Logn4">
					<pdf-value><![CDATA[Logn4(0.3,1.5,0.1,0.9)]]></pdf-value>
				</pdf>
			</entry>
		</parameter>
		<parameter name="depth" dimension="0">
			<id>Field&#46;depth</id>
			<sub-system>Field</sub-system>
			<unit><![CDATA[m]]></unit>
			<entry type="parameter">
				<value><![CDATA[0.25]]></value>
				<pdf function="unif">
					<pdf-value><![CDATA[uniform(0.2,0.3)]]></pdf-value>
				</pdf>
			</entry>
		</parameter>
		<parameter name="dens" dimension="0">
			<id>Field&#46;dens</id>
			<sub-system>Field</sub-system>
			<entry type="parameter">
				<value><![CDATA[1500.0]]></value>
				<pdf function="norm">
					<pdf-value><![CDATA[normal(1500.0,100.0,1200.0,1800.0)]]></pdf-value>
				</pdf>
			</entry>
		</parameter>
		<parameter name="kd" dimension="1" index-lists="Elements">
			<id>kd</id>
			<sub-system/>
			<unit><![CDATA[m^3/kg]]></unit>
			<entry type="parameter">
				<entry-unit><![CDATA[m^3/kg]]></entry-unit>
			</entry>
			<entry type="parameter" index="Cs">
				<entry-reference><![CDATA[made up]]></entry-reference>
				<value><![CDATA[0.27]]></value>
				<pdf function="logt">
					<pdf-value><![CDATA[logtriang(0.05,1.0,0.27)]]></pdf-value>
				</pdf>
			</entry>
			<entry type="parameter" index="Sr">
				<value><![CDATA[0.014]]></value>
				<pdf function="logn">
					<pdf-value><![CDATA[lognormal(0.014,0.01,0.001)]]></pdf-value>
				</pdf>
			</entry>
		</parameter>
		<parameter name="dcf" dimension="1" index-lists="Materials">
			<id>dcf</id>
			<sub-system/>
			<unit><![CDATA[Sv/Bq]]></unit>
			<entry type="parameter">
			</entry>
			<entry type="parameter" index="Cs&#45;137">
				<value><![CDATA[1.3E-8]]></value>
				<pdf function="triang">
					<pdf-value><![CDATA[triang(1.2E-8,1.4E-8,1.3E-8)]]></pdf-value>
				</pdf>
			</entry>
			<entry type="parameter" index="Sr&#45;90">
				<value><![CDATA[2.8E-8]]></value>
				<pdf function="pg">
					<pdf-value><![CDATA[pg(2.7E-8;2.8E-8 2.9E-8,TRUE,1)]]></pdf-value>
				</pdf>
			</entry>
		</parameter>
	</parameter-model>
	<simulation-settings>
		<start-time>&#45;50&#46;0</start-time>
		<end-time>100&#46;0</end-time>
		<time-unit><![CDATA[year]]></time-unit>
		<java-solver>java&#45;ode15s</java-solver>
		<abs-error-tolerance>1&#46;0E&#45;12</abs-error-tolerance>
		<rel-error-tolerance>1&#46;0E&#45;9</rel-error-tolerance>
	</simulation-settings>
</data-model>`;

/**
 * What Ecolego 6.5 writes for each of `ECOLEGO4_XML`'s distributions, its
 * numbers in order, when it opens the file: the class and the expression by
 * names, as its own reader and writer made them (DistributionParser in its
 * classic mode, then createStringNewStyle).
 */
const ECOLEGO6_PDF = {
	'Logn4(0.3,1.5,0.1,0.9)': ['Logn4', 'logn(gm=0.3,gsd=1.5,trmin=0.1,trmax=0.9)'],
	'uniform(0.2,0.3)': ['unif', 'unif(min=0.2,max=0.3)'],
	'normal(1500.0,100.0,1200.0,1800.0)': ['norm', 'norm(mean=1500.0,sd=100.0,trmin=1200.0,trmax=1800.0)'],
	'logtriang(0.05,1.0,0.27)': ['logt', 'logt(min=0.05,max=1.0,mode=0.27)'],
	'lognormal(0.014,0.01,0.001)': ['logn', 'logn(mean=0.014,sd=0.01,trmin=0.001)'],
	'triang(1.2E-8,1.4E-8,1.3E-8)': ['triang', 'triang(min=1.2E-8,max=1.4E-8,mode=1.3E-8)'],
	'pg(2.7E-8;2.8E-8 2.9E-8,TRUE,1)': ['pg', 'pg(values=2.7E-8;2.8E-8;2.9E-8,inorder=true,pos=1)'],
};

/**
 * `ECOLEGO4_XML`'s model as Ecolego 6 writes it: every index with its `<id>`,
 * a lookup table's time points in each of its entries, the parameters as
 * components of the block model, and each distribution by names.
 */
export function ecolego6Spelling(xml) {
	let out = xml.replace(/<pdf function="[^"]*">(\s*)<pdf-value><!\[CDATA\[([^\]]*)\]\]><\/pdf-value>/g,
		(whole, space, text) => {
			const [fn, named] = ECOLEGO6_PDF[text];
			return `<pdf function="${fn}">${space}<pdf-value><![CDATA[${named}]]></pdf-value>`;
		});
	out = out.replace(/<index name="([^"]*)" enabled="(true|false)"\/>/g,
		'<index name="$1" enabled="$2"><id>$1</id></index>');
	out = out.replace(/(<component name="[^"]*" type="lookup&#45;table"[^>]*>)([\s\S]*?)(<\/component>)/g,
		(whole, open, body, close) => {
			const times = body.match(/\s*<lookup-table-time-points>[\s\S]*?<\/lookup-table-time-points>/);
			if (!times) return whole;
			const inner = body.replace(times[0], '').replace(/(<entry type="lookup&#45;table"[^>]*>)/g,
				`$1\n\t\t\t\t${times[0].trim()}`);
			return open + inner + close;
		});
	const model = out.match(/\s*<parameter-model>([\s\S]*?)<\/parameter-model>/);
	const parameters = model[1]
		.replace(/<parameter name="([^"]*)"/g, '<component name="$1" type="parameter"')
		.replace(/<\/parameter>/g, '</component>');
	return out.replace(model[0], '').replace('\t</block-model>', `${parameters.replace(/^\n/, '')}\t</block-model>`);
}

// ---------------------------------------------------------------------------
// An assessment's stored runs (../src/io/ecoruns.js)

/**
 * A result file as Ecolego writes one: how many simulations and times, then a
 * block per output -- its GUID's low half, its high half, how many bytes
 * follow the 64-byte header -- and the numbers, all big-endian.
 *
 * @param {{simulations?: number, times: number, blocks: Array<{guid: string, values: number[]}>}} spec
 */
export function makeResultFile({ simulations = 1, times, blocks }) {
	const size = 1024 + blocks.reduce((n, b) => n + 64 + b.values.length * 8, 0);
	const bytes = new Uint8Array(size);
	const view = new DataView(bytes.buffer);
	view.setInt32(0, simulations, false);
	view.setInt32(4, times, false);
	let at = 1024;
	for (const b of blocks) {
		const hex = b.guid.replace(/-/g, '');
		for (let i = 0; i < 8; i++) {
			bytes[at + i] = parseInt(hex.slice(16 + 2 * i, 18 + 2 * i), 16);
			bytes[at + 8 + i] = parseInt(hex.slice(2 * i, 2 + 2 * i), 16);
		}
		view.setBigInt64(at + 16, BigInt(b.values.length * 8), false);
		at += 64;
		b.values.forEach((v, i) => view.setFloat64(at + i * 8, v, false));
		at += b.values.length * 8;
	}
	return bytes;
}

/**
 * The model the stored runs below are of: two lists, a compartment on both
 * draining into a second whose name has a space in it, the parameter that is
 * the rate, and an expression.
 */
export const STORED_MODEL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<data-model>
	<project-properties name="Stored runs"/>
	<index-list-model>
		<index-list name="Nuclides"><id>Nuclides</id>
			<index name="Cs&#45;137" enabled="true"><id>Cs&#45;137</id></index>
			<index name="I&#45;129" enabled="true"><id>I&#45;129</id></index>
			<index name="Sr&#45;90" enabled="true"><id>Sr&#45;90</id></index>
		</index-list>
		<index-list name="Objects"><id>Objects</id>
			<index name="Lake" enabled="true"><id>Lake</id></index>
			<index name="Mire" enabled="true"><id>Mire</id></index>
		</index-list>
	</index-list-model>
	<block-model>
		<component name="Soil" type="compartment" dimension="2" index-lists="Nuclides,Objects">
			<id>Soil</id><unit>Bq</unit>
			<entry type="compartment"><initial-condition><![CDATA[1000]]></initial-condition></entry>
		</component>
		<component name="Deep layer" type="compartment" dimension="2" index-lists="Nuclides,Objects">
			<id>Deep layer</id><unit>Bq</unit>
			<entry type="compartment"><initial-condition><![CDATA[0]]></initial-condition></entry>
		</component>
		<connection name="Down" type="transfer&#45;coefficient" source="Soil" target="Deep layer"
		            dimension="2" index-lists="Nuclides,Objects">
			<id>Down</id>
			<entry type="transfer"><transfer-equation><![CDATA[k]]></transfer-equation></entry>
		</connection>
		<component name="k" type="parameter" dimension="0"><id>k</id><unit>1/year</unit>
			<entry type="parameter"><value>0.1</value></entry>
		</component>
		<component name="Dose" type="expression" dimension="0"><id>Dose</id><unit>Sv</unit>
			<entry type="expression"><equation><![CDATA[2*time]]></equation></entry>
		</component>
	</block-model>
	<simulation-settings>
		<start-time>0.0</start-time><end-time>10.0</end-time><time-unit>year</time-unit>
		<java-solver>java&#45;ode45</java-solver>
		<abs-error-tolerance>1.0E-6</abs-error-tolerance>
	</simulation-settings>
</data-model>`;

/** What the stored runs hold, worked out from the names so a test can say what it expects. */
export const STORED = {
	times: [0, 1, 10],
	nuclides: ['Cs-137', 'I-129', 'Sr-90'],
	objects: ['Lake', 'Mire'],
	soil: (n, o, ti) => (n === 2 && o === 1 && ti === 2 ? 1e-9 : 1000 + 100 * n + 10 * o + ti),
	deep: (n, o, ti) => 5 + n + o + ti,
	rate: 0.1,
	dose: (ti) => [0, 2, 20][ti],
};

const guidOf = (k) => `8BAF1D9C-F29F-11E6-9877-${k.toString(16).toUpperCase().padStart(12, '0')}`;
const xmlText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/-/g, '&#45;');

/**
 * An assessment's files beside its model.xml: simulation.xml and the result
 * files of the runs, written as Ecolego `version` 6 or 5 writes them. Ecolego
 * 6: one file per run named by its GUID, the lists named once for the run, the
 * first index fastest, and a transfer stored as its flux. Ecolego 5: one run,
 * in results.dta, each output's own lists, the last index fastest, and a
 * transfer stored as its rate. Version 6 carries three runs: an archived one
 * dated later, the current one, and a probabilistic one -- and with
 * `stranger`, a fourth, current and newest, that saved only an output the
 * model does not have.
 *
 * The probabilistic run is `sims` realisations, realisation s being the single
 * run with every amount times s + 1 and the rate times s + 1 too -- so a
 * stored flux is `rate × amount` with both moving, and its rate is only got
 * back by dividing realisation by realisation. Ecolego 5 writes it as its one
 * run, `Probabilistic`, with the times in the first realisation's row only, as
 * Ecolego 5 does (`sampledFive`).
 */
export function storedRunFiles({ version = 6, stranger = false, sims = 2, sampledFive = false } = {}) {
	const S = STORED;
	const nt = S.times.length;
	const dims2 = [S.nuclides, S.objects];
	// Every cell of the two lists in the order the file stores them.
	const cells = [];
	if (version === 6) {
		for (let o = 0; o < S.objects.length; o++) for (let n = 0; n < S.nuclides.length; n++) cells.push([n, o]);
	} else {
		for (let n = 0; n < S.nuclides.length; n++) for (let o = 0; o < S.objects.length; o++) cells.push([n, o]);
	}
	const series2 = (f) => {
		const out = [];
		for (let ti = 0; ti < nt; ti++) for (const [n, o] of cells) out.push(f(n, o, ti));
		return out;
	};
	// Realisation `sim` of the run: the single run when it is 0 and there is
	// one, scaled as the doc above says otherwise.
	const rate = (sim) => S.rate * (sim + 1);
	const soil = (sim) => (n, o, ti) => S.soil(n, o, ti) * (sim + 1);
	const outputs = [
		// Spelt as the files spell it, which is not always as this tool does.
		{
			id: 'time', dims: [], td: true, unit: version === 6 ? 'year' : 'y', values: S.times,
			at: (sim) => (version === 5 && sim > 0 ? S.times.map(() => 0) : S.times),
		},
		{ id: 'Soil', dims: dims2, td: true, unit: 'Bq', values: series2(S.soil), at: (sim) => series2(soil(sim)) },
		{
			id: 'Deep layer', dims: dims2, td: true, unit: 'Bq', values: series2(S.deep),
			at: (sim) => series2((n, o, ti) => S.deep(n, o, ti) * (sim + 1)),
		},
		{
			id: 'Down', dims: dims2, td: true, unit: version === 6 ? 'Bq/year' : '1/year',
			values: series2((n, o, ti) => (version === 6 ? S.rate * S.soil(n, o, ti) : S.rate)),
			at: (sim) => series2((n, o, ti) => (version === 6 ? rate(sim) * soil(sim)(n, o, ti) : rate(sim))),
		},
		{ id: 'k', dims: [], td: false, unit: '1/year', values: [S.rate], at: (sim) => [rate(sim)] },
		{
			id: 'Dose', dims: [], td: true, unit: 'Sv', values: S.times.map((t, ti) => S.dose(ti)),
			at: (sim) => S.times.map((t, ti) => S.dose(ti) * (sim + 1)),
		},
		{ id: 'Gone', dims: [], td: true, unit: '', values: [1, 2, 3] },
	].map((o, k) => ({ ...o, guid: guidOf(k + 1) }));
	// What a run of some other model saved: the clock, and a block this one
	// has never had.
	const elsewhere = [
		outputs[0],
		{ id: 'Nowhere', dims: [], td: true, unit: 'Bq', values: S.times.map(() => 1), guid: guidOf(99) },
	];
	const listNames = (dims) => dims.map((d) => (d === S.nuclides ? 'Nuclides' : 'Objects'));
	const outputXml = (o) => {
		const lists = version === 6
			? ` index-lists="${listNames(o.dims).join('&#44;')}"`
			: '';
		const own = version === 6 ? ''
			: `<index-lists>${o.dims.map((d) => `<index-list>${d.map((i) => `<index>${xmlText(i)}</index>`).join('')}</index-list>`).join('')}</index-lists>`;
		return `<output-info id="${xmlText(o.id)}" type="SIMULATION" guid="${xmlText(o.guid)}"${lists}>`
			+ `<time-dependent>${o.td}</time-dependent>${own}`
			+ `<output-units><output-unit indices=""><![CDATA[${o.unit}]]></output-unit></output-units></output-info>`;
	};
	const listsXml = '<index-lists>'
		+ [['Nuclides', S.nuclides], ['Objects', S.objects]]
			.map(([name, idx]) => `<index-list name="${name}">${idx.map((i) => `<index>${xmlText(i)}</index>`).join('')}</index-list>`)
			.join('')
		+ '</index-lists>';
	const context = ({ guid, name, date, archived, type = 'DETERMINISTIC', saved = outputs }) => (version === 6
		? `<simulation-context guid="${xmlText(guid)}"${archived ? ' archive="true"' : ''}><simulation-info>`
			+ `<simulation-info-type>${type}</simulation-info-type><simulation-name>${xmlText(name)}</simulation-name>`
			+ `<date>${date}</date><start-time>0&#46;0</start-time><end-time>10&#46;0</end-time>`
			+ '<time-unit><![CDATA[Years]]></time-unit><abs-error-tolerance>1&#46;0E&#45;6</abs-error-tolerance>'
			+ `</simulation-info>${listsXml}<simulation-outputs>${saved.map(outputXml).join('')}</simulation-outputs>`
			+ '</simulation-context>'
		: `<simulation-context><simulation-info><simulation-info-type>${sampledFive ? 'Probabilistic' : 'Deterministic'}`
			+ `</simulation-info-type><simulation-name></simulation-name></simulation-info>`
			+ `<simulation-outputs>${outputs.map(outputXml).join('')}</simulation-outputs></simulation-context>`);
	// A single run is its values; a probabilistic one each realisation's after
	// the one before.
	const file = (simulations = 1, saved = outputs) => makeResultFile({
		simulations,
		times: nt,
		blocks: saved.map((o) => ({
			guid: o.guid,
			values: simulations === 1 ? o.values
				: Array.from({ length: simulations }, (_, sim) => (o.at ? o.at(sim) : o.values)).flat(),
		})),
	});
	const runs = version === 6
		? [
			{ guid: 'A0000000-0000-0000-0000-000000000001', name: 'Older', date: 2000, archived: true },
			{ guid: 'A0000000-0000-0000-0000-000000000002', name: 'Now', date: 1000, archived: false },
			{ guid: 'A0000000-0000-0000-0000-000000000003', name: 'Sampled', date: 3000, type: 'PROBABILISTIC', sims },
			...(stranger
				? [{ guid: 'A0000000-0000-0000-0000-000000000004', name: 'Elsewhere', date: 4000, archived: false, saved: elsewhere }]
				: []),
		]
		: [{}];
	const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><simulation-model>`
		+ `${runs.map(context).join('')}</simulation-model>`;
	return [
		{ name: 'simulation.xml', text: xml },
		...(version === 6
			? [
				...runs.map((r) => ({ name: `simulation/results/${r.guid}.dta`, bytes: file(r.sims ?? 1, r.saved) })),
				// The empty file Ecolego 6 leaves beside them.
				{ name: 'simulation/results/results.dta', bytes: new Uint8Array(1024) },
			]
			: [{ name: 'simulation\\results\\results.dta', bytes: file(sampledFive ? sims : 1) }]),
	];
}

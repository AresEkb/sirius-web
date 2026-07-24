/*******************************************************************************
 * Copyright (c) 2025, 2026 Obeo.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Obeo - initial API and implementation
 *******************************************************************************/
package org.eclipse.sirius.components.diagrams.components;

import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import org.eclipse.sirius.components.diagrams.LabelRotation;
import org.eclipse.sirius.components.diagrams.LabelStyle;
import org.eclipse.sirius.components.diagrams.LabelVisibility;
import org.eclipse.sirius.components.diagrams.LineStyle;
import org.eclipse.sirius.components.diagrams.description.LabelStyleDescription;
import org.eclipse.sirius.components.diagrams.events.IDiagramEvent;
import org.eclipse.sirius.components.diagrams.events.appearance.EditAppearanceEvent;
import org.eclipse.sirius.components.diagrams.events.appearance.label.ILabelAppearanceChange;
import org.eclipse.sirius.components.diagrams.renderer.LabelAppearanceHandler;
import org.eclipse.sirius.components.diagrams.renderer.LabelAppearanceProperty;
import org.eclipse.sirius.components.representations.VariableManager;

/**
 * Use to create the label style and their necessary diagram events.
 *
 * @author mcharfadi
 */
public class LabelStyleComponentProvider {

    public LabelStyle getLabelStyle(String id, List<IDiagramEvent> diagramEvents, Set<String> previousCustomizedStyleProperties, Optional<LabelStyle> optionalPreviousLabelStyle, LabelStyleDescription labelStyleDescription, VariableManager variableManager, Set<String> newCustomizedStyleProperties) {
        List<ILabelAppearanceChange> appearanceChanges = diagramEvents.stream()
                .filter(EditAppearanceEvent.class::isInstance)
                .map(EditAppearanceEvent.class::cast)
                .flatMap(appearanceEvent -> appearanceEvent.changes().stream())
                .filter(ILabelAppearanceChange.class::isInstance)
                .map(ILabelAppearanceChange.class::cast)
                .filter(appearanceChange -> Objects.equals(id, appearanceChange.labelId()))
                .toList();

        LabelAppearanceHandler labelAppearanceHandler = new LabelAppearanceHandler(appearanceChanges, previousCustomizedStyleProperties, optionalPreviousLabelStyle.orElse(null));

        String color = this.getAppearanceValue(labelAppearanceHandler.getColor(() -> labelStyleDescription.getColorProvider().apply(variableManager)), LabelAppearanceHandler.COLOR, newCustomizedStyleProperties);
        Integer fontSize = this.getAppearanceValue(labelAppearanceHandler.getFontSize(() -> labelStyleDescription.getFontSizeProvider().apply(variableManager)), LabelAppearanceHandler.FONT_SIZE, newCustomizedStyleProperties);
        Boolean bold = this.getAppearanceValue(labelAppearanceHandler.isBold(() -> labelStyleDescription.getBoldProvider().apply(variableManager)), LabelAppearanceHandler.BOLD, newCustomizedStyleProperties);
        Boolean italic = this.getAppearanceValue(labelAppearanceHandler.isItalic(() -> labelStyleDescription.getItalicProvider().apply(variableManager)), LabelAppearanceHandler.ITALIC, newCustomizedStyleProperties);
        Boolean strikeThrough = this.getAppearanceValue(labelAppearanceHandler.isStrikeThrough(() -> labelStyleDescription.getStrikeThroughProvider().apply(variableManager)), LabelAppearanceHandler.STRIKE_THROUGH, newCustomizedStyleProperties);
        Boolean underline = this.getAppearanceValue(labelAppearanceHandler.isUnderline(() -> labelStyleDescription.getUnderlineProvider().apply(variableManager)), LabelAppearanceHandler.UNDERLINE, newCustomizedStyleProperties);
        String background = this.getAppearanceValue(labelAppearanceHandler.getBackground(() -> labelStyleDescription.getBackgroundProvider().apply(variableManager)), LabelAppearanceHandler.BACKGROUND, newCustomizedStyleProperties);
        String borderColor = this.getAppearanceValue(labelAppearanceHandler.getBorderColor(() -> labelStyleDescription.getBorderColorProvider().apply(variableManager)), LabelAppearanceHandler.BORDER_COLOR, newCustomizedStyleProperties);
        Integer borderRadius = this.getAppearanceValue(labelAppearanceHandler.getBorderRadius(() -> labelStyleDescription.getBorderRadiusProvider().apply(variableManager)), LabelAppearanceHandler.BORDER_RADIUS, newCustomizedStyleProperties);
        Integer borderSize = this.getAppearanceValue(labelAppearanceHandler.getBorderSize(() -> labelStyleDescription.getBorderSizeProvider().apply(variableManager)), LabelAppearanceHandler.BORDER_SIZE, newCustomizedStyleProperties);
        LineStyle borderLineStyle = this.getAppearanceValue(labelAppearanceHandler.getBorderStyle(() -> labelStyleDescription.getBorderStyleProvider().apply(variableManager)), LabelAppearanceHandler.BORDER_STYLE, newCustomizedStyleProperties);
        LabelVisibility visibility = this.getAppearanceValue(labelAppearanceHandler.getVisibility(() -> labelStyleDescription.getVisibilityProvider().apply(variableManager)), LabelAppearanceHandler.VISIBILITY, newCustomizedStyleProperties);

        LabelRotation rotation = this.getAppearanceValue(labelAppearanceHandler.getRotation(() -> labelStyleDescription.getRotationProvider().apply(variableManager)), LabelAppearanceHandler.ROTATION, newCustomizedStyleProperties);

        List<String> iconURL = labelStyleDescription.getIconURLProvider().apply(variableManager);
        String maxWidth = labelStyleDescription.getMaxWidthProvider().apply(variableManager);

        return LabelStyle.newLabelStyle()
                .color(color)
                .fontSize(fontSize)
                .bold(bold)
                .italic(italic)
                .strikeThrough(strikeThrough)
                .underline(underline)
                .iconURL(iconURL)
                .background(background)
                .borderColor(borderColor)
                .borderRadius(borderRadius)
                .borderSize(borderSize)
                .borderStyle(borderLineStyle)
                .maxWidth(maxWidth)
                .visibility(visibility)
                .rotation(rotation)
                .build();
    }

    private <T> T getAppearanceValue(LabelAppearanceProperty<T> appearance, String property, Set<String> newCustomizedStyleProperties) {
        if (appearance.customized()) {
            newCustomizedStyleProperties.add(property);
        }
        return appearance.value();
    }

}
